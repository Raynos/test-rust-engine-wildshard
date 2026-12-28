//! The lens opens and closes as Nine Dragon V2's does. The numbers are from V2's own code (class `Eye` in its
//! src/look/dark.ts under three.js 0.187, by a page that makes the same three pictures). On this machine's own card;
//! without one the test says so and passes.

use gpu::rows::Lens;
use wgpu::util::DeviceExt as _;

const SIZE: [u32; 2] = [160, 100];

/// Red, twice green, four times blue: sparse lamps in the dark, one side and part of every field bright, a bright middle.
fn picture(which: usize, x: i32, y: i32) -> f32 {
    match which {
        0 if (x * 7 + y * 13) % 32 == 0 => 8.0,
        0 => ((x ^ y) & 15) as f32 / 256.0,
        1 => (if (6..=8).contains(&(y % 10)) { 4.0 } else { 1.0 / 64.0 }) * (if x >= 80 { 1.0 } else { 0.25 }),
        _ if (x - 80).pow(2) + (y - 50).pow(2) < 900 => 1.0,
        _ => 1.0 / 128.0,
    }
}

/// Which picture it sees and the seconds since the last one, then what V2 makes of it: the stops, and times the light.
const V2: [(usize, Option<f32>, f32, f32); 8] = [
    (0, None, 0.7705, 1.3173),
    (1, Some(1.0 / 60.0), 0.6904, 1.2801),
    (1, Some(1.0 / 60.0), 0.6147, 1.2459),
    (2, Some(1.0 / 60.0), 0.6333, 1.2542),
    (2, Some(0.5), 0.7207, 1.2940),
    (2, Some(0.0), 0.7207, 1.2940),
    (0, Some(1.0 / 30.0), 0.7236, 1.2954),
    (0, Some(1.0 / 30.0), 0.7266, 1.2968),
];

/// The same with a light picture that is larger than what is drawn, as at Low.
fn measured(lens: &Lens, larger: u32) -> Option<Vec<[f32; 2]>> {
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).ok()?;
    let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: None,
        source: wgpu::ShaderSource::Wgsl(gpu::wgsl::LENS.into()),
    });
    let pipeline = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
        label: None,
        layout: None,
        module: &module,
        entry_point: Some("main"),
        compilation_options: Default::default(),
        cache: None,
    });
    let [w, h] = SIZE;
    let size = wgpu::Extent3d {
        width: w * larger,
        height: h * larger,
        depth_or_array_layers: 1,
    };
    let views: Vec<_> = (0..3)
        .map(|which| {
            let texels: Vec<[f32; 4]> = (0..size.height as i32)
                .flat_map(|y| (0..size.width as i32).map(move |x| (x, y)))
                .map(|(x, y)| {
                    let inside = x < w as i32 && y < h as i32;
                    let v = if inside { picture(which, x, y) } else { 1e4 };
                    [v, v / 2.0, v / 4.0, 1.0]
                })
                .collect();
            let halves: Vec<u16> = texels.as_flattened().iter().map(|&v| half(v)).collect();
            let d = wgpu::TextureDescriptor {
                label: None,
                size,
                mip_level_count: 1,
                sample_count: 1,
                dimension: wgpu::TextureDimension::D2,
                format: wgpu::TextureFormat::Rgba16Float,
                usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
                view_formats: &[],
                texture_binding_view_dimension: None,
            };
            let bytes = bytemuck::cast_slice(&halves);
            let texture = device.create_texture_with_data(&queue, &d, wgpu::util::TextureDataOrder::LayerMajor, bytes);
            texture.create_view(&Default::default())
        })
        .collect();
    let smooth = device.create_sampler(&wgpu::SamplerDescriptor {
        mag_filter: wgpu::FilterMode::Linear,
        min_filter: wgpu::FilterMode::Linear,
        ..Default::default()
    });
    let buffer = |size, usage| {
        device.create_buffer(&wgpu::BufferDescriptor {
            label: None,
            size,
            usage,
            mapped_at_creation: false,
        })
    };
    use wgpu::BufferUsages as U;
    let now = buffer(32, U::UNIFORM | U::COPY_DST);
    let eye = buffer(8, U::STORAGE | U::COPY_SRC);
    let back = buffer(8 * V2.len() as u64, U::MAP_READ | U::COPY_DST);
    for (i, (which, passed, ..)) in V2.into_iter().enumerate() {
        let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: None,
            layout: &pipeline.get_bind_group_layout(0),
            entries: &[
                wgpu::BindingResource::TextureView(&views[which]),
                wgpu::BindingResource::Sampler(&smooth),
                now.as_entire_binding(),
                eye.as_entire_binding(),
            ]
            .into_iter()
            .enumerate()
            .map(|(i, resource)| wgpu::BindGroupEntry {
                binding: i as u32,
                resource,
            })
            .collect::<Vec<_>>(),
        });
        let row = lens.row([1.0 / larger as f32; 2], passed, 1);
        queue.write_buffer(&now, 0, bytemuck::cast_slice(&row));
        let mut encoder = device.create_command_encoder(&Default::default());
        let mut pass = encoder.begin_compute_pass(&Default::default());
        pass.set_pipeline(&pipeline);
        pass.set_bind_group(0, &group, &[]);
        pass.dispatch_workgroups(1, 1, 1);
        drop(pass);
        encoder.copy_buffer_to_buffer(&eye, 0, &back, 8 * i as u64, 8);
        queue.submit([encoder.finish()]);
    }
    back.slice(..).map_async(wgpu::MapMode::Read, |r| r.expect("map"));
    device.poll(wgpu::PollType::wait_indefinitely()).expect("poll");
    let bytes = back.slice(..).get_mapped_range().expect("mapped").to_vec();
    Some(bytemuck::cast_slice(&bytes).to_vec())
}

/// These few numbers are 0 or have few digits, so all of them fit a 16-bit float.
fn half(v: f32) -> u16 {
    if v == 0.0 { 0 } else { ((v.to_bits() - (112 << 23)) >> 13) as u16 }
}

#[test]
fn it_opens_as_v2s_does() {
    let lens = Lens {
        exposure: 1.32 * 1.3,
        key: 0.057,
        share: 0.86 * 0.6,
        most: 1.5,
    };
    for larger in [1, 2] {
        let Some(ours) = measured(&lens, larger) else {
            eprintln!("no graphics card here");
            return;
        };
        for ((which, passed, stops, times), own) in V2.into_iter().zip(ours) {
            eprintln!("picture {which} after {passed:?} s: V2 {stops} stops, x {times}; ours {own:?}");
            assert!((own[0] - stops).abs() < 0.005 && (own[1] - times).abs() < 0.005);
        }
    }
}
