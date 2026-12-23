//! Draws one body from `crates/hero`: a depth picture as the sun sees it, the body, and its shadow on the
//! ground. It has pipelines and buffers of its own and changes nothing that the world is drawn with.

use bytemuck::{Pod, Zeroable};
use glam::Vec3;
use hero::{Hero, MOST_BONES, Matrix};

/// Paints that a body may have.
pub const PAINTS: usize = 64;
/// Pixels of the sun's picture on each side.
pub const SUN_SIDE: u32 = 512;
/// Metres from the camera from which on the second, simpler surface does.
const FAR: f32 = 20.0;

/// The whole shader module.
pub fn code() -> String {
    [
        include_str!("wgsl/world.wgsl"),
        include_str!("../../../packages/shader/prelude/helpers.wgsl"),
        include_str!("wgsl/shade.wgsl"),
        include_str!("wgsl/hero.wgsl"),
    ]
    .concat()
}

/// A corner's parts: WebGPU's name for the numbers, and the byte where they start.
pub const CORNER: [(&str, u32); 6] = [
    ("uint16x4", 0),
    ("snorm16x2", 8),
    ("unorm16x2", 12),
    ("uint8x4", 16),
    ("unorm8x4", 20),
    ("unorm8x4", 24),
];

/// Where a body is, and what light gets there.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Stand {
    /// The feet, in metres of the zone's cell and as seen from the camera.
    pub feet: Vec3,
    pub from_camera: Vec3,
    pub yaw: f32,
    /// The zone's space, whose sun, sky and fog it gets.
    pub space: u32,
    /// How much sun and how much sky gets there, 0 to 1.
    pub light: [f32; 2],
    /// Metres from the feet down to the ground, and the way that faces. None: too far down.
    pub ground: Option<(f32, Vec3)>,
    /// Up to eight lamps, as in `SeenRow`: a byte each, counted from 1, and the row that they count from.
    pub lamps: [u32; 3],
    /// How much of it to draw, 0 to 1.
    pub shows: f32,
}

/// `HeroRow` in hero.wgsl.
#[repr(C)]
#[derive(Clone, Copy, Debug, Pod, Zeroable)]
pub struct HeroRow {
    at: [f32; 4],
    rel: [f32; 4],
    low: [f32; 4],
    size: [f32; 4],
    ground: [f32; 4],
    lamps: [u32; 4],
    sky: [f32; 4],
    paints: [[f32; 4]; PAINTS],
    pub bones: [Matrix; MOST_BONES],
}

impl HeroRow {
    /// Without a place yet, and with all bones at 0.
    pub fn new(hero: &Hero) -> Result<Self, String> {
        if hero.paints.len() > PAINTS {
            return Err(format!("{} has more than {PAINTS} paints", hero.name));
        }
        let mut row = Self::zeroed();
        row.low = hero.low.extend(0.0).into();
        row.size = hero.size.extend(0.0).into();
        for (to, p) in row.paints.iter_mut().zip(&hero.paints) {
            let [r, g, b] = p.colour;
            *to = [r, g, b, p.cut as u8 as f32];
        }
        Ok(row)
    }

    pub fn stand(&mut self, s: &Stand) {
        let (sin, cos) = s.yaw.sin_cos();
        self.at = s.feet.extend(cos).into();
        self.rel = s.from_camera.extend(sin).into();
        self.low[3] = s.shows;
        self.size[3] = s.light[0];
        self.sky[0] = s.light[1];
        let (down, normal) = s.ground.unwrap_or((-1.0, Vec3::Y));
        self.ground = normal.extend(down).into();
        self.lamps = [s.lamps[0], s.lamps[1], s.lamps[2], s.space];
    }

    /// The indexes to draw.
    pub fn level(&self, hero: &Hero) -> std::ops::Range<u32> {
        let far = Vec3::from_slice(&self.rel[..3]).length() > FAR;
        let level = (far as usize).min(hero.levels.len() - 1);
        hero.levels[level].indexes.clone()
    }
}

#[cfg(target_arch = "wasm32")]
pub use card::{HeroPainter, Tools};

#[cfg(target_arch = "wasm32")]
mod card {
    use super::*;
    use crate::device::Gpu;
    use crate::gently::Order;
    use crate::js::{FrameQueue, get, list, message, obj, set};
    use crate::pipelines::{blend_add, compile_messages, depth_state};
    use crate::pools::{COPY_DST, Pools, UNIFORM, buffer};
    use js_sys::{Array, Function, Object, Promise, Reflect, Uint8Array};
    use wasm_bindgen::prelude::*;
    use wasm_bindgen_futures::JsFuture;
    use web_sys::{
        GpuBindGroup, GpuBindGroupLayout, GpuBuffer, GpuCommandEncoder, GpuIndexFormat,
        GpuRenderPassEncoder, GpuRenderPipeline, GpuShaderModule, GpuTexture,
    };

    const VERTEX: u32 = 1;
    const FRAGMENT: u32 = 2;
    // GPUBufferUsage and GPUTextureUsage values, from the WebGPU specification.
    const INDEX: u32 = 0x10;
    const CORNERS: u32 = 0x20;
    const PICTURE_COPY_DST: u32 = 0x2;
    const SAMPLED: u32 = 0x4;
    const DRAWN_TO: u32 = 0x10;
    const PICTURE: &str = "rgba8unorm-srgb";
    /// Halves a picture: each pixel is the middle of four.
    const HALVE: &str = "
@group(0) @binding(0) var whole: texture_2d<f32>;
@group(0) @binding(1) var smoothly: sampler;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f {
  return textureSampleLevel(whole, smoothly, at.xy * 2.0 / vec2f(textureDimensions(whole)), 0.0);
}";

    fn text(e: JsValue) -> String {
        message(&e)
    }
    fn all(parts: &[Object]) -> JsValue {
        list(&parts.iter().map(|p| p.as_ref()).collect::<Vec<_>>())
    }

    /// One body on the card. A frame allocates nothing in Rust.
    pub struct HeroPainter {
        hero: Hero,
        row: HeroRow,
        rows: GpuBuffer,
        corners: GpuBuffer,
        indexes: GpuBuffer,
        place: GpuBindGroup,
        looks: GpuBindGroup,
        sun_pass: Object,
        sun: GpuRenderPipeline,
        body: GpuRenderPipeline,
        ground: GpuRenderPipeline,
        /// Somebody has said where it stands.
        stands: bool,
    }

    /// What `HeroPainter::new` needs of the renderer, so that nothing of that is borrowed while it waits.
    pub struct Tools {
        device: web_sys::GpuDevice,
        queue: web_sys::GpuQueue,
        world: GpuBindGroupLayout,
        light: &'static str,
        samples: u32,
        rows: GpuBuffer,
        corners: GpuBuffer,
        indexes: GpuBuffer,
    }

    impl Tools {
        /// Makes the buffers and fills them.
        pub fn new(gpu: &Gpu, pools: &Pools, hero: &Hero, file: &[u8]) -> Result<Self, String> {
            let filled = |label: &str, bytes: &[u8], usage: u32| -> Result<GpuBuffer, String> {
                // Both the size and what is written must be a multiple of 4.
                let mut whole = bytes.to_vec();
                whole.resize(bytes.len().next_multiple_of(4), 0);
                let b = buffer(gpu, label, whole.len() as u64, usage | COPY_DST)?;
                pools.write(&b, 0, &whole);
                Ok(b)
            };
            let bytes = size_of::<HeroRow>() as u64;
            Ok(Tools {
                device: gpu.device.clone(),
                queue: gpu.queue.clone(),
                world: pools.world_layout.clone(),
                light: gpu.light_format,
                samples: gpu.setup.samples,
                rows: buffer(gpu, "hero", bytes, UNIFORM | COPY_DST)?,
                corners: filled("hero corners", &file[hero.corners.clone()], CORNERS)?,
                indexes: filled("hero indexes", &file[hero.indexes.clone()], INDEX)?,
            })
        }

        fn layout(&self, parts: &[(u32, &str, Object)]) -> Result<GpuBindGroupLayout, String> {
            let parts: Vec<Object> = (0u32..)
                .zip(parts)
                .map(|(i, (stages, kind, what))| {
                    obj(&[
                        ("binding", i.into()),
                        ("visibility", (*stages).into()),
                        (kind, what.into()),
                    ])
                })
                .collect();
            self.device
                .create_bind_group_layout(obj(&[("entries", all(&parts))]).unchecked_ref())
                .map_err(text)
        }
        fn layouts(&self, parts: &[&GpuBindGroupLayout]) -> JsValue {
            let parts: Vec<&JsValue> = parts.iter().map(|p| p.as_ref()).collect();
            let d = obj(&[("bindGroupLayouts", list(&parts))]);
            self.device.create_pipeline_layout(d.unchecked_ref()).into()
        }
        fn bind(&self, layout: &GpuBindGroupLayout, parts: &[JsValue]) -> GpuBindGroup {
            let parts: Vec<Object> = (0u32..)
                .zip(parts)
                .map(|(i, r)| obj(&[("binding", i.into()), ("resource", r.clone())]))
                .collect();
            let d = obj(&[("layout", layout.into()), ("entries", all(&parts))]);
            self.device.create_bind_group(d.unchecked_ref())
        }
        fn module(&self, code: &str) -> GpuShaderModule {
            self.device
                .create_shader_module(obj(&[("code", code.into())]).unchecked_ref())
        }
        fn start(&self, d: &Object, m: GpuShaderModule) -> (Promise, GpuShaderModule) {
            let p = self.device.create_render_pipeline_async(d.unchecked_ref());
            (p.unchecked_into(), m)
        }
        fn sampler(&self, more: &[(&str, JsValue)]) -> JsValue {
            let d = obj(&[
                ("magFilter", "linear".into()),
                ("minFilter", "linear".into()),
            ]);
            for (name, value) in more {
                set(&d, name, value);
            }
            self.device
                .create_sampler_with_descriptor(d.unchecked_ref())
                .into()
        }
    }

    impl HeroPainter {
        /// Decodes the picture and compiles three pipelines, and one for the picture's smaller sizes. It
        /// takes some frames, and holds none of them up.
        pub async fn new(tools: Tools, hero: Hero, file: &[u8]) -> Result<Self, String> {
            let t = &tools;
            let row = HeroRow::new(&hero)?;
            let plain = Object::new;
            let place_layout = t.layout(&[(VERTEX | FRAGMENT, "buffer", plain())])?;
            let depth = obj(&[("sampleType", "depth".into())]);
            let compares = obj(&[("type", "comparison".into())]);
            let looks_layout = t.layout(&[
                (FRAGMENT, "texture", plain()),
                (FRAGMENT, "sampler", plain()),
                (FRAGMENT, "texture", depth),
                (FRAGMENT, "sampler", compares),
            ])?;
            let halve_layout = t.layout(&[
                (FRAGMENT, "texture", plain()),
                (FRAGMENT, "sampler", plain()),
            ])?;

            let parts: Vec<Object> = (0u32..)
                .zip(CORNER)
                .map(|(i, (format, at))| {
                    obj(&[
                        ("shaderLocation", i.into()),
                        ("format", format.into()),
                        ("offset", at.into()),
                    ])
                })
                .collect();
            let corner = obj(&[
                ("arrayStride", (hero::VERTEX as u32).into()),
                ("attributes", all(&parts)),
            ]);
            let code = code();
            // What is common to the three: `target` is None for the sun's picture.
            let order =
                |name: &'static str, vertex: &'static str, depth, target: Option<(_, _)>| {
                    let m = t.module(&code);
                    let v = obj(&[("module", (&m).into()), ("entryPoint", vertex.into())]);
                    if vertex != "vs_ground" {
                        set(&v, "buffers", &list(&[&corner]));
                    }
                    let d = obj(&[("vertex", v.into()), ("depthStencil", depth)]);
                    let mut groups = vec![&t.world, &place_layout];
                    if let Some((entry, target)) = target {
                        let target: Object = target;
                        let entry: &str = entry;
                        groups.push(&looks_layout);
                        let f = obj(&[
                            ("module", (&m).into()),
                            ("entryPoint", entry.into()),
                            ("targets", list(&[&target])),
                        ]);
                        set(&d, "fragment", &f);
                        set(&d, "multisample", &obj(&[("count", t.samples.into())]));
                    }
                    set(&d, "layout", &t.layouts(&groups));
                    Order::new(name, move || t.start(&d, m))
                };
            let solid = obj(&[("format", t.light.into())]);
            // Multiplies what is there, and leaves its alpha.
            let blend = obj(&[
                ("color", blend_add("zero", "src").into()),
                ("alpha", blend_add("zero", "one").into()),
            ]);
            let darkens = obj(&[("format", t.light.into()), ("blend", blend.into())]);
            let orders = vec![
                order(
                    "hero in the sun",
                    "vs_sun",
                    depth_state(true, "less").into(),
                    None,
                ),
                order(
                    "hero",
                    "vs_body",
                    depth_state(true, "greater").into(),
                    Some(("fs_body", solid)),
                ),
                order(
                    "hero's shadow",
                    "vs_ground",
                    depth_state(false, "greater").into(),
                    Some(("fs_ground", darkens)),
                ),
                Order::new("hero's picture", || {
                    let m = t.module(HALVE);
                    let target = obj(&[("format", PICTURE.into())]);
                    let f = obj(&[("module", (&m).into()), ("targets", list(&[&target]))]);
                    let d = obj(&[
                        ("layout", t.layouts(&[&halve_layout])),
                        ("vertex", obj(&[("module", (&m).into())]).into()),
                        ("fragment", f.into()),
                    ]);
                    t.start(&d, m)
                }),
            ];
            // One after another, and without a word to the loading screen, which is long gone.
            let mut done = Vec::with_capacity(4);
            for order in orders {
                let (promise, module) = (order.start)();
                match JsFuture::from(promise).await {
                    Ok(p) => done.push(p.unchecked_into::<GpuRenderPipeline>()),
                    Err(e) => {
                        let detail = compile_messages(&module).await;
                        return Err(format!("{}: {}\n{detail}", order.name, message(&e)));
                    }
                }
            }
            let mut done = done.into_iter();
            let mut next = || done.next().expect_throw("four pipelines");
            let (sun, body, ground, halve) = (next(), next(), next(), next());

            let smooth = t.sampler(&[
                ("mipmapFilter", "linear".into()),
                ("maxAnisotropy", 4.into()),
            ]);
            let nearer = t.sampler(&[("compare", "less-equal".into())]);
            let picture = picture(t, &file[hero.picture.clone()], &halve, |view| {
                t.bind(&halve_layout, &[view, smooth.clone()])
            })
            .await?;
            let d = obj(&[
                ("label", "hero in the sun".into()),
                (
                    "size",
                    Array::of2(&SUN_SIDE.into(), &SUN_SIDE.into()).into(),
                ),
                ("format", "depth32float".into()),
                ("usage", (SAMPLED | DRAWN_TO).into()),
            ]);
            let shadow = t.device.create_texture(d.unchecked_ref()).map_err(text)?;
            let shadow: JsValue = shadow.create_view().map_err(text)?.into();
            let depth = obj(&[
                ("view", shadow.clone()),
                ("depthLoadOp", "clear".into()),
                ("depthStoreOp", "store".into()),
                ("depthClearValue", 1.into()),
            ]);
            let sun_pass = obj(&[
                ("colorAttachments", Array::new().into()),
                ("depthStencilAttachment", depth.into()),
            ]);
            let seen: JsValue = picture.create_view().map_err(text)?.into();
            let rows = obj(&[("buffer", (&t.rows).into())]);
            Ok(HeroPainter {
                place: t.bind(&place_layout, &[rows.into()]),
                looks: t.bind(&looks_layout, &[seen, smooth, shadow, nearer]),
                hero,
                row,
                rows: tools.rows,
                corners: tools.corners,
                indexes: tools.indexes,
                sun_pass,
                sun,
                body,
                ground,
                stands: false,
            })
        }

        pub fn hero(&self) -> &Hero {
            &self.hero
        }

        /// Where it is in the next frame, or that it isn't there. `bones` fills in its matrices.
        pub fn stand(
            &mut self,
            pools: &Pools,
            at: Option<Stand>,
            bones: impl FnOnce(&Hero, &mut [Matrix; MOST_BONES]),
        ) {
            self.stands = at.is_some_and(|s| s.shows > 0.0);
            if let Some(s) = at.filter(|_| self.stands) {
                self.row.stand(&s);
                bones(&self.hero, &mut self.row.bones);
                pools.write(&self.rows, 0, std::slice::from_ref(&self.row));
            }
        }

        fn draw_with(&self, pass: &GpuRenderPassEncoder, pipeline: &GpuRenderPipeline) {
            pass.set_pipeline(pipeline);
            pass.set_vertex_buffer(0, Some(&self.corners));
            pass.set_index_buffer(&self.indexes, GpuIndexFormat::Uint16);
            let level = self.row.level(&self.hero);
            let count = level.end - level.start;
            pass.draw_indexed_with_instance_count_and_first_index(count, 1, level.start);
        }

        /// A pass of its own, before the one that draws the world.
        pub fn draw_sun(&self, encoder: &GpuCommandEncoder, pools: &Pools) {
            if !self.stands {
                return;
            }
            let Ok(pass) = encoder.begin_render_pass(self.sun_pass.unchecked_ref()) else {
                return;
            };
            pass.set_bind_group(0, Some(&pools.world));
            pass.set_bind_group(1, Some(&self.place));
            self.draw_with(&pass, &self.sun);
            pass.end();
        }

        /// Inside the world's pass, after everything solid and before the sky and what is see-through. Then
        /// the world's own indexes are set again.
        pub fn draw(&self, main: &GpuRenderPassEncoder, pools: &Pools) {
            if !self.stands {
                return;
            }
            main.set_bind_group(1, Some(&self.place));
            main.set_bind_group(2, Some(&self.looks));
            // The shadow first: it is for the ground, not for the body.
            main.set_pipeline(&self.ground);
            main.draw(6);
            self.draw_with(main, &self.body);
            main.set_index_buffer(&pools.indices, GpuIndexFormat::Uint32);
        }
    }

    /// The WebP on the card, with all its smaller sizes. Its alpha says where paint goes and not how clear
    /// it is, so nothing may multiply the colours by it.
    async fn picture(
        t: &Tools,
        webp: &[u8],
        halve: &GpuRenderPipeline,
        bind: impl Fn(JsValue) -> GpuBindGroup,
    ) -> Result<GpuTexture, String> {
        let global = js_sys::global();
        let blob: Function = get(&global, "Blob").unchecked_into();
        let bytes = Array::of1(&Uint8Array::from(webp));
        let kind = obj(&[("type", "image/webp".into())]);
        let blob = Reflect::construct(&blob, &Array::of2(&bytes, &kind)).map_err(text)?;
        let how = obj(&[
            ("premultiplyAlpha", "none".into()),
            ("colorSpaceConversion", "none".into()),
        ]);
        let read: Function = get(&global, "createImageBitmap").unchecked_into();
        let read: Promise = read
            .call2(&global, &blob, &how)
            .map_err(text)?
            .unchecked_into();
        let bitmap = JsFuture::from(read).await.map_err(text)?;
        let side = |name| get(&bitmap, name).as_f64().unwrap_or(1.0) as u32;
        let (w, h) = (side("width"), side("height"));
        let mips = w.min(h).ilog2().min(7) + 1;
        let size = Array::of2(&w.into(), &h.into());
        let d = obj(&[
            ("label", "hero's picture".into()),
            ("size", (&size).into()),
            ("mipLevelCount", mips.into()),
            ("format", PICTURE.into()),
            ("usage", (SAMPLED | DRAWN_TO | PICTURE_COPY_DST).into()),
        ]);
        let picture = t.device.create_texture(d.unchecked_ref()).map_err(text)?;
        let to = obj(&[("texture", (&picture).into())]);
        t.queue
            .unchecked_ref::<FrameQueue>()
            .copy_picture(&obj(&[("source", bitmap)]), &to, &size)
            .map_err(text)?;
        let encoder = t.device.create_command_encoder();
        let mip = |n: u32| -> Result<JsValue, String> {
            let d = obj(&[("baseMipLevel", n.into()), ("mipLevelCount", 1.into())]);
            let view = picture.create_view_with_descriptor(d.unchecked_ref());
            Ok(view.map_err(text)?.into())
        };
        for n in 1..mips {
            let target = obj(&[
                ("view", mip(n)?),
                ("loadOp", "clear".into()),
                ("storeOp", "store".into()),
            ]);
            let d = obj(&[("colorAttachments", list(&[&target]))]);
            let pass = encoder.begin_render_pass(d.unchecked_ref()).map_err(text)?;
            pass.set_pipeline(halve);
            pass.set_bind_group(0, Some(&bind(mip(n - 1)?)));
            pass.draw(3);
            pass.end();
        }
        t.queue.submit(&[encoder.finish()]);
        Ok(picture)
    }
}
