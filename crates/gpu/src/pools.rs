//! The engine's graphics memory: a fixed set of buffers and one tile texture, taken once.

use js_sys::Array;
use wasm_bindgen::prelude::*;
use web_sys::{
    GpuBindGroup, GpuBindGroupLayout, GpuBuffer, GpuExtent3dDict, GpuTexelCopyBufferLayout,
    GpuTexelCopyTextureInfo, GpuTexture,
};

use crate::device::Gpu;
use crate::js::{message, obj, set};
use crate::rows::*;

// GPUBufferUsage and GPUShaderStage values, from the WebGPU specification.
pub(crate) const MAP_READ: u32 = 0x1;
pub(crate) const COPY_SRC: u32 = 0x4;
pub(crate) const COPY_DST: u32 = 0x8;
const INDEX: u32 = 0x10;
pub(crate) const UNIFORM: u32 = 0x40;
const STORAGE: u32 = 0x80;
const INDIRECT: u32 = 0x100;
pub(crate) const QUERY_RESOLVE: u32 = 0x200;
const VERTEX: u32 = 1;
const FRAGMENT: u32 = 2;
const COMPUTE: u32 = 4;

pub struct Pools {
    pub sizes: PoolSizes,
    queue: web_sys::GpuQueue,
    pub(crate) frame: GpuBuffer,
    cull_info: GpuBuffer,
    pages: GpuBuffer,
    near_pages: GpuBuffer,
    placed: GpuBuffer,
    instances: GpuBuffer,
    zones: GpuBuffer,
    materials: GpuBuffer,
    live: GpuBuffer,
    tex_table: GpuBuffer,
    pub(crate) indices: GpuBuffer,
    pub(crate) args: GpuBuffer,
    pub(crate) args_reset: GpuBuffer,
    tiles: GpuTexture,
    tile_to: GpuTexelCopyTextureInfo,
    tile_origin: js_sys::Object,
    tile_layout: GpuTexelCopyBufferLayout,
    tile_size: GpuExtent3dDict,
    pub(crate) world_layout: GpuBindGroupLayout,
    pub(crate) world: GpuBindGroup,
    pub(crate) cull_layout: GpuBindGroupLayout,
    pub(crate) cull: GpuBindGroup,
}

pub(crate) fn buffer(gpu: &Gpu, label: &str, bytes: u64, usage: u32) -> Result<GpuBuffer, String> {
    let d = obj(&[
        ("label", label.into()),
        ("size", (bytes as f64).into()),
        ("usage", usage.into()),
    ]);
    gpu.device
        .create_buffer(d.unchecked_ref())
        .map_err(|e| message(&e))
}

fn layout(gpu: &Gpu, entries: &[(u32, u32, &str)]) -> GpuBindGroupLayout {
    let all = Array::new();
    for &(binding, stages, kind) in entries {
        let what = match kind {
            "tiles" => ("texture", obj(&[("viewDimension", "2d-array".into())])),
            "picture" => ("texture", obj(&[])),
            "sampler" => ("sampler", obj(&[])),
            "uniform" => ("buffer", obj(&[])),
            _ => ("buffer", obj(&[("type", kind.into())])),
        };
        all.push(&obj(&[
            ("binding", binding.into()),
            ("visibility", stages.into()),
            (what.0, what.1.into()),
        ]));
    }
    let d = obj(&[("entries", all.into())]);
    gpu.device
        .create_bind_group_layout(d.unchecked_ref())
        .expect_throw("bind group layout")
}

fn bind(gpu: &Gpu, layout: &GpuBindGroupLayout, resources: &[(u32, JsValue)]) -> GpuBindGroup {
    let all = Array::new();
    for (binding, r) in resources {
        all.push(&obj(&[
            ("binding", (*binding).into()),
            ("resource", r.clone()),
        ]));
    }
    let d = obj(&[("layout", layout.into()), ("entries", all.into())]);
    gpu.device.create_bind_group(d.unchecked_ref())
}

impl Pools {
    pub fn new(gpu: &Gpu, sizes: PoolSizes) -> Result<Pools, String> {
        let store = |label: &str, count: u32, size: usize, extra: u32| {
            buffer(
                gpu,
                label,
                count as u64 * size as u64,
                STORAGE | COPY_DST | extra,
            )
        };
        let frame = buffer(
            gpu,
            "frame",
            size_of::<FrameRow>() as u64,
            UNIFORM | COPY_DST,
        )?;
        let cull_info = buffer(gpu, "cull", 16, UNIFORM | COPY_DST)?;
        let pages = store("pages", sizes.pages, PAGE_BYTES as usize, 0)?;
        let near_pages = store("near pages", sizes.pages, 4, 0)?;
        let placed = store("placed", sizes.placed, size_of::<PlacedRow>(), 0)?;
        let instances = store("instances", sizes.instances, size_of::<InstanceRow>(), 0)?;
        let zones = store("spaces", sizes.spaces, size_of::<ZoneRow>(), 0)?;
        let materials = store("materials", sizes.materials, size_of::<MaterialRow>(), 0)?;
        let live = store("live values", sizes.live, 4, 0)?;
        let tex_table = store("texture table", sizes.tex_table, 4, 0)?;
        let indices = store("indices", sizes.indices, 4, INDEX)?;
        let args = store(
            "draws",
            sizes.draw_lists,
            size_of::<DrawArgs>(),
            INDIRECT | COPY_SRC,
        )?;
        let args_reset = store(
            "empty draws",
            sizes.draw_lists,
            size_of::<DrawArgs>(),
            COPY_SRC,
        )?;

        let layers = sizes.tiles.div_ceil(TILES_PER_LAYER);
        let size = js_sys::Array::of3(&512.into(), &256.into(), &layers.into());
        let d = obj(&[
            ("label", "tiles".into()),
            ("size", size.into()),
            ("format", "astc-4x4-unorm".into()),
            (
                "viewFormats",
                Array::of1(&"astc-4x4-unorm-srgb".into()).into(),
            ),
            ("usage", (0x2 | 0x4).into()), // COPY_DST | TEXTURE_BINDING
        ]);
        let tiles = gpu
            .device
            .create_texture(d.unchecked_ref())
            .map_err(|e| message(&e))?;
        let view = |format: &str| {
            let d = obj(&[("dimension", "2d-array".into()), ("format", format.into())]);
            tiles
                .create_view_with_descriptor(d.unchecked_ref())
                .map_err(|e| message(&e))
        };
        let (tiles_plain, tiles_srgb) = (view("astc-4x4-unorm")?, view("astc-4x4-unorm-srgb")?);
        let d = obj(&[
            ("magFilter", "linear".into()),
            ("minFilter", "linear".into()),
        ]);
        let sampler = gpu.device.create_sampler_with_descriptor(d.unchecked_ref());

        // Room for the solid picture and the mirror, which `ws_screen` will read. The layout
        // is part of every compiled shader, so it has to hold them from the start.
        let d = obj(&[
            ("label", "no picture".into()),
            ("size", Array::of2(&1.into(), &1.into()).into()),
            ("format", gpu.light_format.into()),
            ("usage", 0x4.into()), // TEXTURE_BINDING
        ]);
        let empty = gpu
            .device
            .create_texture(d.unchecked_ref())
            .map_err(|e| message(&e))?;
        let empty_picture = JsValue::from(empty.create_view().map_err(|e| message(&e))?);

        let (v, f, vf) = (VERTEX, FRAGMENT, VERTEX | FRAGMENT);
        let ro = "read-only-storage";
        let world_layout = layout(
            gpu,
            &[
                (0, vf, "uniform"),
                (1, v, ro),
                (2, v, ro),
                (3, v, ro),
                (4, vf, ro),
                (5, vf, ro),
                (6, vf, ro),
                (7, vf, ro),
                (8, f, ro),
                (9, f, "tiles"),
                (10, f, "sampler"),
                (11, f, "tiles"),
                (12, f, "picture"),
                (13, f, "picture"),
            ],
        );
        let whole = |b: &GpuBuffer| JsValue::from(obj(&[("buffer", b.into())]));
        let world = bind(
            gpu,
            &world_layout,
            &[
                (0, whole(&frame)),
                (1, whole(&pages)),
                (2, whole(&near_pages)),
                (3, whole(&placed)),
                (4, whole(&instances)),
                (5, whole(&zones)),
                (6, whole(&materials)),
                (7, whole(&live)),
                (8, whole(&tex_table)),
                (9, tiles_plain.into()),
                (10, sampler.into()),
                (11, tiles_srgb.into()),
                (12, empty_picture.clone()),
                (13, empty_picture),
            ],
        );
        let c = COMPUTE;
        let cull_layout = layout(
            gpu,
            &[
                (0, c, "uniform"),
                (1, c, ro),
                (2, c, ro),
                (3, c, ro),
                (4, c, ro),
                (5, c, "storage"),
                (6, c, "storage"),
                (7, c, "uniform"),
            ],
        );
        let cull = bind(
            gpu,
            &cull_layout,
            &[
                (0, whole(&frame)),
                (1, whole(&pages)),
                (2, whole(&near_pages)),
                (3, whole(&placed)),
                (4, whole(&instances)),
                (5, whole(&indices)),
                (6, whole(&args)),
                (7, whole(&cull_info)),
            ],
        );
        let tile_origin = obj(&[("x", 0.into()), ("y", 0.into()), ("z", 0.into())]);
        let tile_to = obj(&[
            ("texture", (&tiles).into()),
            ("origin", (&tile_origin).into()),
        ]);
        let tile_layout = obj(&[("bytesPerRow", 512.into()), ("rowsPerImage", 32.into())]);
        let tile_size = obj(&[("width", 128.into()), ("height", 128.into())]);
        Ok(Pools {
            sizes,
            queue: gpu.queue.clone(),
            frame,
            cull_info,
            pages,
            near_pages,
            placed,
            instances,
            zones,
            materials,
            live,
            tex_table,
            indices,
            args,
            args_reset,
            tiles,
            tile_to: tile_to.unchecked_into(),
            tile_origin,
            tile_layout: tile_layout.unchecked_into(),
            tile_size: tile_size.unchecked_into(),
            world_layout,
            world,
            cull_layout,
            cull,
        })
    }

    pub(crate) fn write<T: bytemuck::NoUninit>(&self, to: &GpuBuffer, first: u32, rows: &[T]) {
        let at = first as f64 * size_of::<T>() as f64;
        // A write past the end is a browser error, which the device's error log catches.
        let _ = self
            .queue
            .write_buffer_with_f64_and_u8_slice(to, at, bytemuck::cast_slice(rows));
    }

    /// Copies one whole page into a slot. Allowed during a frame; the caller keeps to the
    /// limit of 32 a frame.
    pub fn write_page(&self, slot: u32, page: &[u8]) {
        assert!(slot < self.sizes.pages && page.len() == PAGE_BYTES as usize);
        let at = slot as f64 * PAGE_BYTES as f64;
        let _ = self
            .queue
            .write_buffer_with_f64_and_u8_slice(&self.pages, at, page);
    }

    /// Copies one 128 x 128 ASTC 4x4 tile into a slot. Allowed during a frame.
    pub fn write_tile(&self, slot: u32, tile: &[u8]) {
        assert!(slot < self.sizes.tiles && tile.len() == TILE_BYTES as usize);
        set(&self.tile_origin, "x", &((slot & 3) * 128).into());
        set(&self.tile_origin, "y", &(((slot >> 2) & 1) * 128).into());
        set(&self.tile_origin, "z", &(slot / TILES_PER_LAYER).into());
        let _ = self
            .queue
            .write_texture_with_u8_slice_and_gpu_extent_3d_dict(
                &self.tile_to,
                tile,
                &self.tile_layout,
                &self.tile_size,
            );
    }

    /// Says which slot holds the NEAR page of each geometry page, or `NONE`.
    pub fn write_near_pages(&self, first: u32, slots: &[u32]) {
        self.write(&self.near_pages, first, slots);
    }
    pub fn write_placed(&self, first: u32, rows: &[PlacedRow]) {
        self.write(&self.placed, first, rows);
    }
    pub fn write_instances(&self, first: u32, rows: &[InstanceRow]) {
        self.write(&self.instances, first, rows);
    }
    pub fn write_spaces(&self, first: u32, rows: &[ZoneRow]) {
        self.write(&self.zones, first, rows);
    }
    pub fn write_materials(&self, first: u32, rows: &[MaterialRow]) {
        self.write(&self.materials, first, rows);
    }
    pub fn write_live(&self, first: u32, values: &[f32]) {
        self.write(&self.live, first, values);
    }
    pub fn write_tex_table(&self, first: u32, words: &[u32]) {
        self.write(&self.tex_table, first, words);
    }
    pub(crate) fn write_cull_count(&self, placed: u32) {
        self.write(&self.cull_info, 0, &[placed, 0, 0, 0]);
    }

    /// Gives the memory back at once, instead of when the browser gets round to it.
    pub fn destroy(&self) {
        for b in [
            &self.frame,
            &self.cull_info,
            &self.pages,
            &self.near_pages,
            &self.placed,
            &self.instances,
            &self.zones,
            &self.materials,
            &self.live,
            &self.tex_table,
            &self.indices,
            &self.args,
            &self.args_reset,
        ] {
            b.destroy();
        }
        self.tiles.destroy();
    }
}
