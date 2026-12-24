//! What a copy in shade lacks travels in the upper halves of its cell, and the cell stays what it was. Checked on
//! this machine's own graphics card. Without one the test says so and passes.

use gpu::rows::{InstanceRow, PoolSizes};
use wgpu::util::DeviceExt as _;

/// For each `[cell x, cell z, dark, sun]` what the shaders read back: the cell, the red a face
/// turned away from the sun loses and the green of one that the sun grazes, and what one that looks at the sun loses.
fn on_the_card(asks: &[[u32; 4]]) -> Option<Vec<[u32; 8]>> {
    let instance = wgpu::Instance::default();
    let adapter =
        pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions::default()));
    let (device, queue) = pollster::block_on(
        adapter
            .ok()?
            .request_device(&wgpu::DeviceDescriptor::default()),
    )
    .ok()?;
    let steps = gpu::wgsl::cut_steps(&PoolSizes::LAPTOP);
    let (_, place) = steps.iter().find(|s| s.0 == "place").unwrap();
    let code = format!(
        "{place}
        struct Back {{ cell: vec2i, side: vec2f, dark: vec4f }}
        @group(2) @binding(0) var<storage, read> asks: array<vec4u>;
        @group(2) @binding(1) var<storage, read_write> out: array<Back>;
        @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {{
          let a = asks[id.x];
          var inst: InstanceRow;
          inst.cell = ws_with_dark(bitcast<vec2i>(a.xy), a.z, bitcast<f32>(a.w));
          let up = vec3f(0.0, 1.0, 0.0);
          let away = ws_dark(inst, -up, up).r;
          let along = ws_dark(inst, vec3f(sqrt(0.9375), 0.25, 0.0), up).g;
          out[id.x] = Back(ws_home(inst), vec2f(away, along), vec4f(ws_dark(inst, up, up), 0.0));
        }}"
    );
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
    let size = asks.len() as u64 * 32;
    let buffer = |usage| {
        device.create_buffer(&wgpu::BufferDescriptor {
            label: None,
            size,
            usage,
            mapped_at_creation: false,
        })
    };
    let asks_there = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
        label: None,
        contents: bytemuck::cast_slice(asks),
        usage: wgpu::BufferUsages::STORAGE,
    });
    let out = buffer(wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC);
    let back = buffer(wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST);
    let entries = [&asks_there, &out].map(|b| b.as_entire_binding());
    let mut binding = 0..;
    let entries = entries.map(|resource| wgpu::BindGroupEntry {
        binding: binding.next().unwrap(),
        resource,
    });
    let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: None,
        layout: &pipeline.get_bind_group_layout(2),
        entries: &entries,
    });
    let mut encoder = device.create_command_encoder(&Default::default());
    {
        let mut pass = encoder.begin_compute_pass(&Default::default());
        pass.set_pipeline(&pipeline);
        pass.set_bind_group(2, &group, &[]);
        pass.dispatch_workgroups(asks.len() as u32, 1, 1);
    }
    encoder.copy_buffer_to_buffer(&out, 0, &back, 0, size);
    queue.submit([encoder.finish()]);
    back.slice(..)
        .map_async(wgpu::MapMode::Read, |r| r.expect("map"));
    device
        .poll(wgpu::PollType::wait_indefinitely())
        .expect("poll");
    let view = back.slice(..).get_mapped_range().expect("mapped");
    Some(bytemuck::pod_collect_to_vec(&view[..]))
}

#[test]
fn a_copy_in_shade_keeps_its_cell_and_loses_what_each_face_had() {
    const DARK: [u32; 3] = [200, 100, 255];
    const AWAY: u32 = 51; // a fifth
    let dark = DARK[0] | DARK[1] << 8 | DARK[2] << 16 | AWAY << 24;
    let mut asks = Vec::new();
    for cell in [[0, 0], [-1, 40], [40, -1], [-40, -40], [-32_768, 32_767]] {
        for sun in [0.0f32, 0.3, 0.6, 0.8, 1.0] {
            // From the tables, and as the client writes what no shade darkens.
            for from in [cell, InstanceRow::cell(cell)] {
                asks.push((
                    cell,
                    sun,
                    [from[0] as u32, from[1] as u32, dark, sun.to_bits()],
                ));
            }
        }
    }
    let on_card = asks.iter().map(|a| a.2).collect::<Vec<_>>();
    let Some(back) = on_the_card(&on_card) else {
        eprintln!("no graphics card here");
        return;
    };
    for ((cell, sun, _), b) in asks.iter().zip(back) {
        assert_eq!([b[0] as i32, b[1] as i32], *cell, "sun {sun}");
        // A quarter of the full sun on a face is half of what it can lose, above what it always loses.
        let parts = [
            (4, 0, 1.0),
            (5, 1, 1.0),
            (6, 2, 1.0),
            (2, 0, 0.2),
            (3, 1, 0.6),
        ];
        for (at, k, part) in parts {
            // It begins at 0.6 of the sun and is whole without any.
            let wanted = DARK[k] as f32 / 255.0 * (1.0 - sun / 0.6).max(0.0) * part;
            let is = f32::from_bits(b[at]);
            assert!(
                (is - wanted).abs() <= 0.5 / 255.0 + 1e-4,
                "{cell:?} {sun}: {is} for {wanted}"
            );
        }
    }
}
