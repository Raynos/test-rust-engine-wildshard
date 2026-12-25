//! Tiles of numbers, read by `ws_tile` of `shade.wgsl` on this machine's own card. Without one the test says so and
//! passes.

use wgpu::util::DeviceExt as _;

const SHADE: &str = include_str!("../src/wgsl/shade.wgsl");
/// Texels on a side: 2 x 2 tiles.
const SIDE: usize = 240;
/// Where its tiles lie in the pool, in no order.
const SLOTS: [u32; 4] = [9, 2, 31, 12];
const LAYERS: u32 = 4;
/// What every texel of the pool of colours holds.
const COLOUR: u8 = 77;

/// From its first word to the brace that ends it.
fn part<'a>(code: &'a str, start: &str) -> &'a str {
    let at = code.find(start).unwrap_or_else(|| panic!("no {start}"));
    &code[at..at + code[at..].find("\n}").unwrap() + 2]
}

/// Roads at heights of their own, with nothing beside them: no block of 4 x 4 could hold all of it.
fn height(x: i64, y: i64) -> u8 {
    let (x, y) = (
        x.clamp(0, SIDE as i64 - 1) as usize,
        y.clamp(0, SIDE as i64 - 1) as usize,
    );
    if (x + y / 3) % 23 < 9 {
        (40 + (y / 7 * 31 + x / 23 * 11) % 200) as u8
    } else {
        0
    }
}

/// The whole line that begins so.
fn line<'a>(code: &'a str, start: &str) -> &'a str {
    let at = code.find(start).unwrap_or_else(|| panic!("no {start}"));
    code[at..].lines().next().unwrap()
}

/// What `ws_tile` reads at each place, in texels, with these flags of the texture. `has`: the pipeline is made for a zone
/// with numbers, or for one without: `wgsl::Uses`.
fn read(at: &[[f32; 2]], flags: u32, has: bool) -> Option<Vec<[f32; 4]>> {
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).ok()?;
    let code = [
        "const NONE = 0xffffffffu;
@group(0) @binding(0) var<storage, read> ws_tex_table: array<vec4u>;
@group(0) @binding(1) var ws_tiles: texture_2d_array<f32>;
@group(0) @binding(2) var ws_tiles_srgb: texture_2d_array<f32>;
@group(0) @binding(3) var ws_numbers: texture_2d_array<f32>;
@group(0) @binding(4) var ws_linear: sampler;
@group(0) @binding(5) var<storage, read> asks: array<vec2f>;
@group(0) @binding(6) var<storage, read_write> out: array<vec4f>;",
        line(SHADE, "override ws_has_numbers"),
        line(SHADE, "fn ws_tile_slot("),
        part(SHADE, "fn ws_tile("),
        &format!(
            "@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {{
  if (id.x >= arrayLength(&asks)) {{ return; }}
  out[id.x] = ws_tile(0u, 1u, {flags}u, asks[id.x] / {SIDE}.0, 0u);
}}"
        ),
    ]
    .join("\n");
    let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: None,
        source: wgpu::ShaderSource::Wgsl(code.into()),
    });
    let pipeline = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
        label: None,
        layout: None,
        module: &module,
        entry_point: Some("main"),
        compilation_options: wgpu::PipelineCompilationOptions {
            constants: &[("ws_has_numbers", f64::from(u8::from(has)))],
            ..Default::default()
        },
        cache: None,
    });
    let side = SIDE as u32;
    let mut table = vec![4, 2, 4 | 4 << 16, side | side << 16];
    table.extend(SLOTS);
    let buffer = |contents: &[u8]| {
        device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: None,
            contents,
            usage: wgpu::BufferUsages::STORAGE,
        })
    };
    let (table, asks) = (
        buffer(bytemuck::cast_slice(&table)),
        buffer(bytemuck::cast_slice(at)),
    );
    let pool = |format, bytes: &[u8]| {
        let size = wgpu::Extent3d {
            width: 512,
            height: 256,
            depth_or_array_layers: LAYERS,
        };
        let d = wgpu::TextureDescriptor {
            label: None,
            size,
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format,
            usage: wgpu::TextureUsages::TEXTURE_BINDING,
            view_formats: &[],
            texture_binding_view_dimension: None,
        };
        let t = device.create_texture_with_data(&queue, &d, Default::default(), bytes);
        t.create_view(&wgpu::TextureViewDescriptor {
            dimension: Some(wgpu::TextureViewDimension::D2Array),
            ..Default::default()
        })
    };
    let texels = 512 * 256 * LAYERS as usize;
    let mut numbers = vec![200u8; texels];
    for (i, slot) in SLOTS.iter().map(|s| *s as usize).enumerate() {
        for (y, x) in (0..128usize).flat_map(|y| (0..128usize).map(move |x| (y, x))) {
            let to = slot / 8 * 512 * 256 + (slot / 4 % 2 * 128 + y) * 512 + slot % 4 * 128 + x;
            let from = |tile: usize, v: usize| (tile * 120 + v) as i64 - 4;
            numbers[to] = height(from(i % 2, x), from(i / 2, y));
        }
    }
    let colours = vec![COLOUR; texels * 4];
    let views = [
        pool(wgpu::TextureFormat::Rgba8Unorm, &colours),
        pool(wgpu::TextureFormat::Rgba8UnormSrgb, &colours),
        pool(wgpu::TextureFormat::R8Unorm, &numbers),
    ];
    let sampler = device.create_sampler(&wgpu::SamplerDescriptor {
        mag_filter: wgpu::FilterMode::Linear,
        min_filter: wgpu::FilterMode::Linear,
        ..Default::default()
    });
    let size = at.len() as u64 * 16;
    let made = |usage| {
        device.create_buffer(&wgpu::BufferDescriptor {
            label: None,
            size,
            usage,
            mapped_at_creation: false,
        })
    };
    let out = made(wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC);
    let back = made(wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST);
    let view = wgpu::BindingResource::TextureView;
    let all = [
        table.as_entire_binding(),
        view(&views[0]),
        view(&views[1]),
        view(&views[2]),
        wgpu::BindingResource::Sampler(&sampler),
        asks.as_entire_binding(),
        out.as_entire_binding(),
    ];
    let entries: Vec<_> = (0..)
        .zip(all)
        .map(|(binding, resource)| wgpu::BindGroupEntry { binding, resource })
        .collect();
    let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: None,
        layout: &pipeline.get_bind_group_layout(0),
        entries: &entries,
    });
    let mut encoder = device.create_command_encoder(&Default::default());
    {
        let mut pass = encoder.begin_compute_pass(&Default::default());
        pass.set_pipeline(&pipeline);
        pass.set_bind_group(0, &group, &[]);
        pass.dispatch_workgroups(at.len().div_ceil(64) as u32, 1, 1);
    }
    encoder.copy_buffer_to_buffer(&out, 0, &back, 0, size);
    queue.submit([encoder.finish()]);
    back.slice(..).map_async(wgpu::MapMode::Read, |r| r.unwrap());
    device.poll(wgpu::PollType::wait_indefinitely()).unwrap();
    let bytes = back.slice(..).get_mapped_range().unwrap();
    Some(bytemuck::cast_slice(&bytes).to_vec())
}

#[test]
fn the_page_reads_every_number_as_it_was() {
    let texels = || (0..SIDE * SIDE).map(|i| [i % SIDE, i / SIDE]);
    let middles: Vec<[f32; 2]> = texels().map(|p| p.map(|v| v as f32 + 0.5)).collect();
    let Some(read_at) = read(&middles, 4, true) else {
        println!("no graphics card here: nothing tested");
        return;
    };
    for ([x, y], v) in texels().zip(&read_at) {
        let want = height(x as i64, y as i64);
        let off = (v[1] * 255.0 - want as f32).abs();
        assert!(off < 0.01, "texel {x}, {y}: {} and not {want}", v[1] * 255.0);
        assert!(v[0] == v[1] && v[1] == v[2] && v[3] == 1.0, "{v:?}");
    }
    // Between four texels it is their mix, across the seams of tiles as well, as far as a card counts: in 256 steps.
    let between: Vec<[f32; 2]> = texels()
        .map(|[x, y]| [x as f32 + (x * 7 + y) as f32 % 16.0 / 16.0, y as f32 + (y * 5 + x) as f32 % 16.0 / 16.0])
        .collect();
    for (p, v) in between.iter().zip(read(&between, 4, true).unwrap()) {
        let q = p.map(|v| v - 0.5);
        let (i, f) = (q.map(|v| v.floor() as i64), q.map(|v| v - v.floor()));
        let at = |dx, dy| height(i[0] + dx, i[1] + dy) as f32;
        let row = |dy| at(0, dy) * (1.0 - f[0]) + at(1, dy) * f[0];
        let want = row(0) * (1.0 - f[1]) + row(1) * f[1];
        assert!((v[1] * 255.0 - want).abs() < 2.1, "{p:?}: {} and not {want}", v[1] * 255.0);
    }
    // Any other picture comes out of the pool of colours, as before, and is the same for a zone that has no numbers.
    let plain = read(&middles[..64], 0, true).unwrap();
    assert!(plain.iter().all(|v| (v[1] * 255.0 - COLOUR as f32).abs() < 0.01));
    assert_eq!(plain, read(&middles[..64], 0, false).unwrap());
    let srgb = read(&middles[..64], 1, true).unwrap();
    assert_eq!(srgb, read(&middles[..64], 1, false).unwrap());
    // And the constant does what it says: without it numbers would come out of the wrong pool.
    let without = read(&middles[..64], 4, false).unwrap();
    assert_eq!(plain, without);
}
