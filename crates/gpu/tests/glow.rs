//! How a painted point's glow goes across a triangle, by `shade.wgsl`, and what of a broken pixel gets into the glow round
//! bright things, by `bloom.wgsl`, run on this machine's own card. Without one the tests say so and pass.

use wgpu::util::DeviceExt as _;

const SHADE: &str = include_str!("../src/wgsl/shade.wgsl");
const BLOOM: &str = include_str!("../src/wgsl/bloom.wgsl");

/// From its first word to the brace that ends it, on the same line or later.
fn part<'a>(code: &'a str, start: &str) -> &'a str {
    let at = code.find(start).unwrap_or_else(|| panic!("no {start}"));
    let line = code[at..].find('\n').unwrap();
    let end = if code[at..at + line].ends_with('}') { line } else { code[at..].find("\n}").unwrap() + 2 };
    &code[at..at + end]
}

const STEPS: usize = 64;

/// Two corners each: how bright it glows in steps from the one to the other.
fn across(pairs: &[[[f32; 4]; 2]]) -> Option<Vec<[f32; STEPS]>> {
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).ok()?;
    let code = [
        part(SHADE, "fn ws_bright("),
        part(SHADE, "fn ws_glow_across("),
        part(SHADE, "fn ws_glow("),
        "@group(0) @binding(0) var<storage, read> pairs: array<array<vec4f, 2>>;
@group(0) @binding(1) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let pair = pairs[id.y];
  let pixel = mix(ws_glow_across(pair[0]), ws_glow_across(pair[1]), f32(id.x) / 63.0);
  out[id.y * 64u + id.x] = ws_bright(ws_glow(pixel));
}",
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
        compilation_options: Default::default(),
        cache: None,
    });
    let rows = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
        label: None,
        contents: bytemuck::cast_slice(pairs.as_flattened()),
        usage: wgpu::BufferUsages::STORAGE,
    });
    let size = (pairs.len() * STEPS * 4) as u64;
    let buffer = |usage| {
        device.create_buffer(&wgpu::BufferDescriptor {
            label: None,
            size,
            usage,
            mapped_at_creation: false,
        })
    };
    let out = buffer(wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC);
    let back = buffer(wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST);
    let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: None,
        layout: &pipeline.get_bind_group_layout(0),
        entries: &[(0, &rows), (1, &out)].map(|(binding, b)| wgpu::BindGroupEntry {
            binding,
            resource: b.as_entire_binding(),
        }),
    });
    let mut encoder = device.create_command_encoder(&Default::default());
    {
        let mut pass = encoder.begin_compute_pass(&Default::default());
        pass.set_pipeline(&pipeline);
        pass.set_bind_group(0, &group, &[]);
        pass.dispatch_workgroups(1, pairs.len() as u32, 1);
    }
    encoder.copy_buffer_to_buffer(&out, 0, &back, 0, size);
    queue.submit([encoder.finish()]);
    back.slice(..)
        .map_async(wgpu::MapMode::Read, |r| r.unwrap());
    device.poll(wgpu::PollType::wait_indefinitely()).unwrap();
    let bytes = back.slice(..).get_mapped_range().unwrap().to_vec();
    Some(bytemuck::cast_slice(&bytes).to_vec())
}

#[test]
fn glow_between_two_points_is_never_brighter_than_at_the_brighter_one() {
    let bright = |c: [f32; 4]| (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) * c[3];
    let dark = [0.004, 0.002, 0.002, 16.0];
    let pairs = [
        // Rock turned away from the sun beside rock in it, as Signal Dunes' file has them.
        [dark, [0.27, 0.13, 0.08, 0.06]],
        [dark, [0.27, 0.13, 0.08, 0.0]],
        // A lamp on a dark wall, and one lamp all over: what is meant to glow stays as it is.
        [[1.0, 0.6, 0.2, 9.0], [0.02, 0.02, 0.03, 0.0]],
        [[1.0, 0.6, 0.2, 9.0], [1.0, 0.6, 0.2, 9.0]],
        // Nothing glows in black.
        [[0.0; 4], [0.0, 0.0, 0.0, 16.0]],
    ];
    let Some(all) = across(&pairs) else {
        return eprintln!("no graphics card here: nothing checked");
    };
    for (i, (steps, ends)) in all.iter().zip(pairs).enumerate() {
        let [a, b] = ends.map(bright);
        let near = |v: f32, want: f32| (v - want).abs() <= 1e-3 * want.abs() + 1e-6;
        assert!(near(steps[0], a) && near(steps[STEPS - 1], b), "pair {i}: {} and {}, not {a} and {b}", steps[0], steps[STEPS - 1]);
        for (k, &v) in steps.iter().enumerate() {
            let t = k as f32 / (STEPS - 1) as f32;
            assert!(near(v, a + (b - a) * t), "pair {i}, {t:.2} of the way: {v}, with {a} and {b} at its ends");
        }
    }
}

/// What `ws_over` takes of each of these pixels, given as half floats. And 1 behind it if it went through all looks for that.
fn taken(pixels: &[[u16; 4]]) -> Option<Vec<[f32; 4]>> {
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).ok()?;
    let code = [
        "@group(0) @binding(0) var ws_from: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> out: array<vec4f>;
const LOOKS = 1u;
const SKY_LOOK = 0u;
// One look and, as behind the real table, two rows more. The second says how bright the sky must be to glow; 0: what is above white.
const ws_looks = array(vec4f(1.0, 1.0, 1.0, 0.0), vec4f(0.0), vec4f(0.0));
var<private> searched: f32 = 0.0;
fn ws_is_mixed(a: f32) -> bool { return false; }
fn ws_mixed_own(a: f32) -> u32 { return 0u; }
fn ws_mixed_sky(a: f32) -> f32 { return 0.0; }
fn ws_look_of(a: f32) -> u32 { return select(LOOKS, 0u, a == 0.0); }
fn ws_nearest_look(a: f32) -> u32 { searched = 1.0; return 0u; }",
        part(BLOOM, "fn ws_over("),
        "@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let over = ws_over(vec2i(id.xy), vec2i(textureDimensions(ws_from)));
  out[id.x] = vec4f(over, searched);
}",
    ]
    .join("\n");
    let module = device.create_shader_module(wgpu::ShaderModuleDescriptor { label: None, source: wgpu::ShaderSource::Wgsl(code.into()) });
    let pipeline = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
        label: None,
        layout: None,
        module: &module,
        entry_point: Some("main"),
        compilation_options: Default::default(),
        cache: None,
    });
    let texture = device.create_texture_with_data(
        &queue,
        &wgpu::TextureDescriptor {
            label: None,
            size: wgpu::Extent3d { width: pixels.len() as u32, height: 1, depth_or_array_layers: 1 },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba16Float,
            usage: wgpu::TextureUsages::TEXTURE_BINDING,
            texture_binding_view_dimension: None,
            view_formats: &[],
        },
        Default::default(),
        bytemuck::cast_slice(pixels),
    );
    let size = (pixels.len() * 16) as u64;
    let buffer = |usage| device.create_buffer(&wgpu::BufferDescriptor { label: None, size, usage, mapped_at_creation: false });
    let out = buffer(wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC);
    let back = buffer(wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST);
    let view = texture.create_view(&Default::default());
    let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: None,
        layout: &pipeline.get_bind_group_layout(0),
        entries: &[
            wgpu::BindGroupEntry { binding: 0, resource: wgpu::BindingResource::TextureView(&view) },
            wgpu::BindGroupEntry { binding: 1, resource: out.as_entire_binding() },
        ],
    });
    let mut encoder = device.create_command_encoder(&Default::default());
    {
        let mut pass = encoder.begin_compute_pass(&Default::default());
        pass.set_pipeline(&pipeline);
        pass.set_bind_group(0, &group, &[]);
        pass.dispatch_workgroups(pixels.len() as u32, 1, 1);
    }
    encoder.copy_buffer_to_buffer(&out, 0, &back, 0, size);
    queue.submit([encoder.finish()]);
    back.slice(..).map_async(wgpu::MapMode::Read, |r| r.unwrap());
    device.poll(wgpu::PollType::wait_indefinitely()).unwrap();
    let bytes = back.slice(..).get_mapped_range().unwrap().to_vec();
    Some(bytemuck::cast_slice(&bytes).to_vec())
}

/// The glow is halved and brought back up several times, so whatever isn't a number in one pixel would be a dark patch there,
/// up to 300 pixels wide.
#[test]
fn a_broken_pixel_stays_one_pixel() {
    const NOT_A_NUMBER: u16 = 0x7e00;
    const WITHOUT_END: u16 = 0x7c00;
    const FOUR: u16 = 0x4400;
    let pixels = [[NOT_A_NUMBER, NOT_A_NUMBER, NOT_A_NUMBER, 0], [NOT_A_NUMBER, FOUR, 0, 0], [WITHOUT_END, WITHOUT_END, FOUR, 0], [FOUR, 0, 0, 0]];
    let Some(all) = taken(&pixels) else {
        return eprintln!("no graphics card here: nothing checked");
    };
    for (pixel, over) in pixels.iter().zip(&all) {
        // More than 65,504 would be without end again in the picture it goes to.
        assert!(over.iter().all(|v| (0.0..=65_504.0).contains(v)), "{pixel:x?} becomes {over:?}");
    }
    // A bright one as ever: what is over 1 of it.
    assert!((all[3][0] - 3.0).abs() < 1e-3, "{:?}", all[3]);
}

/// Only an average of several looks has to be searched for. A pixel below zero, half haze, says itself what it is, and behind a
/// haze that may be half the picture.
#[test]
fn what_a_haze_has_mixed_is_not_searched_for() {
    const FOUR: u16 = 0x4400;
    let (whole, average, mixed) = (0, 0x3800, 0xe9dc);
    let pixels = [whole, average, mixed].map(|alpha| [FOUR, 0, 0, alpha]);
    let Some(all) = taken(&pixels) else {
        return eprintln!("no graphics card here: nothing checked");
    };
    assert_eq!([all[0][3], all[1][3], all[2][3]], [0.0, 1.0, 0.0]);
    assert!(all.iter().all(|over| (over[0] - 3.0).abs() < 1e-3), "{all:?}");
}
