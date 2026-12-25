//! Flat shapes over a picture: what a menu, a map or a line of text is made of. Whoever makes them hands
//! over triangles and images, and they are drawn in one pass.
//!
//! They go either into the engine's own picture ([`crate::Canvas::lay`]), or onto a sheet of glass in
//! front of it that has a device of its own ([`Glass`]): that one is there before the engine is, and
//! stays when the engine has lost the card.

use std::collections::HashMap;

use wgpu::*;

/// A corner of a triangle. The colour is sRGB, with its alpha already in it.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, bytemuck::Pod, bytemuck::Zeroable)]
pub struct Corner {
    /// In points from the upper left corner.
    pub at: [f32; 2],
    /// Of its image, from 0 to 1.
    pub uv: [f32; 2],
    pub colour: [u8; 4],
}

/// An image, or with `at` a piece of one that is there already. The pixels are like a corner's colour.
#[derive(Clone, Debug)]
pub struct Image {
    pub id: u64,
    pub at: Option<[u32; 2]>,
    pub size: [u32; 2],
    pub pixels: Vec<u8>,
}

/// Triangles with one image.
#[derive(Clone, Debug)]
pub struct Part {
    /// Nothing is drawn outside: its left, its top, its width and its height, in pixels.
    pub clip: [u32; 4],
    pub image: u64,
    pub corners: Vec<Corner>,
    pub indices: Vec<u32>,
}

#[derive(Clone, Debug, Default)]
pub struct Drawing {
    /// What is new since the last drawing.
    pub images: Vec<Image>,
    /// Images that nobody needs after this one.
    pub gone: Vec<u64>,
    /// How many points the picture is wide and high.
    pub points: [f32; 2],
    /// One over the other.
    pub parts: Vec<Part>,
}
impl Drawing {
    /// Takes over a newer one, with every image whole: a patch goes into the image that it belongs to.
    pub(crate) fn keep(&mut self, newer: &Drawing) {
        for new in &newer.images {
            let old = self.images.iter_mut().find(|i| i.id == new.id);
            match (new.at, old) {
                (None, Some(old)) => *old = new.clone(),
                (None, None) => self.images.push(new.clone()),
                (Some([x, y]), Some(old)) => {
                    let [from, to] = [new.size[0], old.size[0]].map(|w| w as usize * 4);
                    let start = y as usize * to + x as usize * 4;
                    let rows = old.pixels.get_mut(start..).unwrap_or_default();
                    for (to, from) in rows
                        .chunks_mut(to.max(1))
                        .zip(new.pixels.chunks(from.max(1)))
                    {
                        if let Some(to) = to.get_mut(..from.len()) {
                            to.copy_from_slice(from);
                        }
                    }
                }
                (Some(_), None) => {}
            }
        }
        self.images.retain(|i| !newer.gone.contains(&i.id));
        (self.points, self.parts) = (newer.points, newer.parts.clone());
    }
    /// Puts a newer one in the place of this one. The images of both have to come.
    pub(crate) fn follow(&mut self, newer: Drawing) {
        let Drawing {
            images,
            gone,
            points,
            parts,
        } = newer;
        // An image whose number is used again after it was gone doesn't come from any maker.
        self.images.extend(images);
        self.gone.extend(gone);
        (self.points, self.parts) = (points, parts);
    }
}

const SHADER: &str = "
struct Out { @builtin(position) at: vec4f, @location(0) uv: vec2f, @location(1) colour: vec4f }
@group(0) @binding(0) var<uniform> points: vec4f;
@group(1) @binding(0) var image: texture_2d<f32>;
@group(1) @binding(1) var smooth_: sampler;
@vertex fn corner(@location(0) at: vec2f, @location(1) uv: vec2f, @location(2) colour: vec4f) -> Out {
  let p = at / points.xy * 2.0 - 1.0;
  return Out(vec4f(p.x, -p.y, 0.0, 1.0), uv, colour);
}
@fragment fn paint(v: Out) -> @location(0) vec4f {
  return v.colour * textureSample(image, smooth_, v.uv);
}
";

struct Run {
    clip: [u32; 4],
    image: u64,
    indices: std::ops::Range<u32>,
    base: i32,
}

/// Draws on one device.
pub(crate) struct Brush {
    pipeline: RenderPipeline,
    sampler: Sampler,
    points: Buffer,
    all: BindGroup,
    /// Bytes for the card, used again and again: a new buffer for each write is slow.
    belt: util::StagingBelt,
    corners: Buffer,
    indices: Buffer,
    images: HashMap<u64, (Texture, BindGroup)>,
    gone: Vec<u64>,
    runs: Vec<Run>,
}

const START: u64 = 1 << 16;
fn room(device: &Device, usage: BufferUsages, size: u64) -> Buffer {
    device.create_buffer(&BufferDescriptor {
        label: Some("brush"),
        size,
        usage: usage | BufferUsages::COPY_DST,
        mapped_at_creation: false,
    })
}

impl Brush {
    pub fn new(device: &Device, format: TextureFormat) -> Brush {
        let shader = device.create_shader_module(ShaderModuleDescriptor {
            label: Some("brush"),
            source: ShaderSource::Wgsl(SHADER.into()),
        });
        let targets = [Some(ColorTargetState {
            format,
            blend: Some(BlendState::PREMULTIPLIED_ALPHA_BLENDING),
            write_mask: ColorWrites::ALL,
        })];
        let attributes = vertex_attr_array![0 => Float32x2, 1 => Float32x2, 2 => Unorm8x4];
        let pipeline = device.create_render_pipeline(&RenderPipelineDescriptor {
            label: Some("brush"),
            layout: None,
            vertex: VertexState {
                module: &shader,
                entry_point: Some("corner"),
                compilation_options: Default::default(),
                buffers: &[Some(VertexBufferLayout {
                    array_stride: size_of::<Corner>() as u64,
                    step_mode: VertexStepMode::Vertex,
                    attributes: &attributes,
                })],
            },
            primitive: Default::default(),
            depth_stencil: None,
            multisample: Default::default(),
            fragment: Some(FragmentState {
                module: &shader,
                entry_point: Some("paint"),
                compilation_options: Default::default(),
                targets: &targets,
            }),
            multiview_mask: None,
            cache: None,
        });
        let sampler = device.create_sampler(&SamplerDescriptor {
            mag_filter: FilterMode::Linear,
            min_filter: FilterMode::Linear,
            ..Default::default()
        });
        let points = room(device, BufferUsages::UNIFORM, 16);
        let all = device.create_bind_group(&BindGroupDescriptor {
            label: Some("brush"),
            layout: &pipeline.get_bind_group_layout(0),
            entries: &[BindGroupEntry {
                binding: 0,
                resource: points.as_entire_binding(),
            }],
        });
        Brush {
            pipeline,
            sampler,
            points,
            all,
            belt: util::StagingBelt::new(device.clone(), 1 << 20),
            corners: room(device, BufferUsages::VERTEX, START),
            indices: room(device, BufferUsages::INDEX, START),
            images: HashMap::new(),
            gone: Vec::new(),
            runs: Vec::new(),
        }
    }

    fn take(&mut self, device: &Device, queue: &Queue, i: Image) {
        let [width, height] = i.size;
        if width == 0 || height == 0 {
            return;
        }
        let size = Extent3d {
            width,
            height,
            depth_or_array_layers: 1,
        };
        if i.at.is_none() {
            let texture = device.create_texture(&TextureDescriptor {
                label: Some("brush"),
                size,
                mip_level_count: 1,
                sample_count: 1,
                dimension: TextureDimension::D2,
                format: TextureFormat::Rgba8Unorm,
                usage: TextureUsages::TEXTURE_BINDING | TextureUsages::COPY_DST,
                view_formats: &[],
                texture_binding_view_dimension: None,
            });
            let view = texture.create_view(&Default::default());
            let group = device.create_bind_group(&BindGroupDescriptor {
                label: Some("brush"),
                layout: &self.pipeline.get_bind_group_layout(1),
                entries: &[
                    BindGroupEntry {
                        binding: 0,
                        resource: BindingResource::TextureView(&view),
                    },
                    BindGroupEntry {
                        binding: 1,
                        resource: BindingResource::Sampler(&self.sampler),
                    },
                ],
            });
            self.images.insert(i.id, (texture, group));
        }
        let Some((texture, _)) = self.images.get(&i.id) else {
            return;
        };
        let [x, y] = i.at.unwrap_or_default();
        let to = TexelCopyTextureInfo {
            texture,
            mip_level: 0,
            origin: Origin3d { x, y, z: 0 },
            aspect: TextureAspect::All,
        };
        let layout = TexelCopyBufferLayout {
            offset: 0,
            bytes_per_row: Some(width * 4),
            rows_per_image: None,
        };
        queue.write_texture(to, &i.pixels, layout, size);
    }

    /// From now on this is what gets painted.
    pub fn set(&mut self, device: &Device, queue: &Queue, d: Drawing) {
        for id in self.gone.drain(..) {
            self.images.remove(&id);
        }
        for i in d.images {
            self.take(device, queue, i);
        }
        self.gone = d.gone;
        self.runs.clear();
        let (mut corners, mut indices): (Vec<Corner>, Vec<u32>) = Default::default();
        for p in d.parts {
            if p.clip[2] == 0 || p.clip[3] == 0 || p.indices.is_empty() {
                continue;
            }
            let from = indices.len() as u32;
            self.runs.push(Run {
                clip: p.clip,
                image: p.image,
                indices: from..from + p.indices.len() as u32,
                base: corners.len() as i32,
            });
            corners.extend(p.corners);
            indices.extend(p.indices);
        }
        if self.runs.is_empty() {
            return;
        }
        let points = [d.points[0].max(1.0), d.points[1].max(1.0), 0.0, 0.0];
        let (corners, indices): (&[u8], &[u8]) = (
            bytemuck::cast_slice(&corners),
            bytemuck::cast_slice(&indices),
        );
        let grown = |b: &mut Buffer, usage, bytes: &[u8]| {
            if b.size() < bytes.len() as u64 {
                *b = room(device, usage, (bytes.len() as u64).next_power_of_two());
            }
        };
        grown(&mut self.corners, BufferUsages::VERTEX, corners);
        grown(&mut self.indices, BufferUsages::INDEX, indices);
        let mut encoder = device.create_command_encoder(&Default::default());
        let points: &[u8] = bytemuck::cast_slice(&points);
        for (to, bytes) in [
            (&self.points, points),
            (&self.corners, corners),
            (&self.indices, indices),
        ] {
            let Some(size) = BufferSize::new(bytes.len() as u64) else {
                continue;
            };
            self.belt
                .write_buffer(&mut encoder, to, 0, size)
                .copy_from_slice(bytes);
        }
        self.belt.finish_and_recall_on_submit(&encoder);
        queue.submit([encoder.finish()]);
    }

    pub fn is_empty(&self) -> bool {
        self.runs.is_empty()
    }

    /// Over what is there, or over `ground`.
    pub fn paint(&self, device: &Device, queue: &Queue, t: &Texture, ground: Option<Color>) {
        let view = t.create_view(&Default::default());
        let load = ground.map_or(LoadOp::Load, LoadOp::Clear);
        let mut encoder = device.create_command_encoder(&Default::default());
        {
            let mut pass = encoder.begin_render_pass(&RenderPassDescriptor {
                label: Some("brush"),
                color_attachments: &[Some(RenderPassColorAttachment {
                    view: &view,
                    depth_slice: None,
                    resolve_target: None,
                    ops: Operations {
                        load,
                        store: StoreOp::Store,
                    },
                })],
                ..Default::default()
            });
            pass.set_pipeline(&self.pipeline);
            pass.set_bind_group(0, &self.all, &[]);
            pass.set_vertex_buffer(0, self.corners.slice(..));
            pass.set_index_buffer(self.indices.slice(..), IndexFormat::Uint32);
            for r in &self.runs {
                // The window may have shrunk since this was made.
                let [x, y, w, h] = r.clip;
                let (x, y) = (x.min(t.width()), y.min(t.height()));
                let (w, h) = (w.min(t.width() - x), h.min(t.height() - y));
                let Some((_, group)) = self.images.get(&r.image).filter(|_| w > 0 && h > 0) else {
                    continue;
                };
                pass.set_scissor_rect(x, y, w, h);
                pass.set_bind_group(1, group, &[]);
                pass.draw_indexed(r.indices.clone(), r.base, 0..1);
            }
        }
        queue.submit([encoder.finish()]);
    }
}

/// A sheet of glass in front of the engine's picture, for the window's own thread.
pub struct Glass {
    surface: Surface<'static>,
    device: Device,
    queue: Queue,
    brush: Brush,
    format: TextureFormat,
    alpha: CompositeAlphaMode,
    /// None: it has to be set up.
    size: Option<[u32; 2]>,
}
impl Glass {
    pub fn new(surface: Surface<'static>) -> Result<Glass, String> {
        let ask = RequestAdapterOptions {
            compatible_surface: Some(&surface),
            ..Default::default()
        };
        let adapter = pollster::block_on(crate::instance().request_adapter(&ask));
        let adapter = adapter.map_err(|e| e.to_string())?;
        let ask = DeviceDescriptor {
            label: Some("glass"),
            ..Default::default()
        };
        let made = pollster::block_on(adapter.request_device(&ask));
        let (device, queue) = made.map_err(|e| e.to_string())?;
        let can = surface.get_capabilities(&adapter);
        // Not one that turns the colours into sRGB: they are already.
        let format = can.formats.iter().find(|f| !f.has_srgb_suffix());
        let format = *format.ok_or("the window has no plain colours")?;
        let alpha = CompositeAlphaMode::PreMultiplied;
        let clear = can.alpha_modes.contains(&alpha);
        Ok(Glass {
            brush: Brush::new(&device, format),
            surface,
            device,
            queue,
            format,
            alpha: if clear {
                alpha
            } else {
                CompositeAlphaMode::Auto
            },
            size: None,
        })
    }
    /// Shows it. `size` is the window's, in pixels.
    pub fn show(&mut self, d: Drawing, size: [u32; 2]) {
        self.brush.set(&self.device, &self.queue, d);
        if size.contains(&0) {
            return;
        }
        if self.size != Some(size) {
            let setup = SurfaceConfiguration {
                usage: TextureUsages::RENDER_ATTACHMENT,
                format: self.format,
                color_space: Default::default(),
                width: size[0],
                height: size[1],
                present_mode: PresentMode::Fifo,
                desired_maximum_frame_latency: 2,
                alpha_mode: self.alpha,
                view_formats: Vec::new(),
            };
            self.surface.configure(&self.device, &setup);
            self.size = Some(size);
        }
        match self.surface.get_current_texture() {
            CurrentSurfaceTexture::Success(t) | CurrentSurfaceTexture::Suboptimal(t) => {
                let clear = Some(Color::TRANSPARENT);
                self.brush
                    .paint(&self.device, &self.queue, &t.texture, clear);
                self.queue.present(t);
            }
            CurrentSurfaceTexture::Timeout | CurrentSurfaceTexture::Occluded => {}
            _ => self.size = None,
        }
        // Buffers come back to the belt only when somebody looks.
        let _ = self.device.poll(PollType::Poll);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_is_kept_has_every_image_whole() {
        let image = |id, at, size: [u32; 2], v: u8| Image {
            id,
            at,
            size,
            pixels: vec![v; (size[0] * size[1] * 4) as usize],
        };
        let mut kept = Drawing::default();
        let of = |images, gone| Drawing {
            images,
            gone,
            ..Default::default()
        };
        kept.keep(&of(
            vec![image(1, None, [4, 3], 1), image(2, None, [1, 1], 9)],
            vec![],
        ));
        kept.keep(&of(vec![image(1, Some([2, 1]), [2, 2], 5)], vec![2]));
        assert_eq!(kept.images.len(), 1);
        let first: Vec<u8> = kept.images[0].pixels.chunks(4).map(|p| p[0]).collect();
        assert_eq!(first, [1, 1, 1, 1, 1, 1, 5, 5, 1, 1, 5, 5]);
    }
}
