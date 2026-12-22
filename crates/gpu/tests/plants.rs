//! The shader's rule for where plants stand is the cook's, checked on this machine's own
//! graphics card. Without one the test says so and passes.

use format::field::{FieldRow, MAX_PLANTS};
use wgpu::util::DeviceExt as _;

const PLANTS: usize = 8_192;

/// Runs `wgsl/plant.wgsl` for each `[start, i, n, shapes]`, and `ws_thin` for `[distance, reach,
/// more, rank]`.
fn on_the_card(asks: &[[u32; 4]], thin: &[[f32; 4]]) -> Option<Vec<[u32; 12]>> {
    let instance = wgpu::Instance::default();
    let adapter =
        pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions::default()));
    let (device, queue) = pollster::block_on(
        adapter
            .ok()?
            .request_device(&wgpu::DeviceDescriptor::default()),
    )
    .ok()?;
    let code = format!(
        "{}
        struct Out {{ at: vec2u, chance: f32, turn: f32, tall: f32, shape: u32, rank: f32, start: u32,
                      keep: f32, wide: f32, grown: f32, spare: u32 }}
        @group(0) @binding(0) var<storage, read> asks: array<vec4u>;
        @group(0) @binding(1) var<storage, read> thin: array<vec4f>;
        @group(0) @binding(2) var<storage, read_write> out: array<Out>;
        @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {{
          let a = asks[id.x];
          let start = ws_tile_start(a.x, bitcast<vec2i>(a.zw));
          let p = ws_plant(start, a.y & 0xffffu, a.y >> 16u, 1u + a.y % 4u);
          let d = thin[id.x];
          let t = ws_thin(d.x, d.y, d.z, p.rank);
          out[id.x] = Out(p.at, p.chance, p.turn, p.tall, p.shape, p.rank, start, t.x, t.y,
                          ws_grown(t.x, d.w), 0u);
        }}",
        gpu::wgsl::plant_rule()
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
    let input = |bytes: &[u8]| {
        device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: None,
            contents: bytes,
            usage: wgpu::BufferUsages::STORAGE,
        })
    };
    let size = asks.len() as u64 * 48;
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
    let buffers = [
        input(bytemuck::cast_slice(asks)),
        input(bytemuck::cast_slice(thin)),
        out.clone(),
    ];
    let entries: Vec<_> = buffers
        .iter()
        .enumerate()
        .map(|(i, b)| wgpu::BindGroupEntry {
            binding: i as u32,
            resource: b.as_entire_binding(),
        })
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
        pass.dispatch_workgroups(asks.len().div_ceil(64) as u32, 1, 1);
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
fn the_shader_and_the_cook_agree_on_every_plant() {
    let field = |k: usize| FieldRow {
        seed: 0x9e37_79b9u32.wrapping_mul(k as u32 / 97),
        shapes: 1,
        reach: 40.0 + (k % 7) as f32 * 30.0,
        ..Default::default()
    };
    let (mut asks, mut thin, mut expected) = (Vec::new(), Vec::new(), Vec::new());
    for k in 0..PLANTS {
        let f = field(k);
        // Every size of tile from one plant to the most there may be.
        let n = [1, 2, 3, 64, 100, 2_880, 9_999, MAX_PLANTS][k % 8];
        let i = (k as u32 * 37) % n;
        let tile = [k as i32 % 23 - 11, -(k as i32 % 31)];
        let packed = i | n << 16;
        let start = f.start(tile);
        let p = FieldRow {
            shapes: 1 + packed % 4,
            ..f
        }
        .plant(start, i, n);
        let (d, more) = (k as f32 * 0.03, 0.5 + (k % 3) as f32 * 0.5);
        let t = f.thin_more(d, more);
        asks.push([f.seed, packed, tile[0] as u32, tile[1] as u32]);
        thin.push([d, f.reach, more, p.rank]);
        expected.push((start, p, t, t.grown(p.rank)));
    }
    let Some(out) = on_the_card(&asks, &thin) else {
        eprintln!("no graphics card, so nothing was compared");
        return;
    };
    for (k, (o, (start, p, t, grown))) in out.iter().zip(expected).enumerate() {
        let f = |i: usize| f32::from_bits(o[i]);
        // Whole numbers, and what comes straight from them: to the bit.
        assert_eq!(
            (o[7], [o[0], o[1]], o[5]),
            (start, p.at, p.shape),
            "plant {k}"
        );
        assert_eq!((f(2), f(3), f(4)), (p.chance, p.turn, p.tall), "plant {k}");
        // Division may be a hair off on a graphics card.
        for (what, a, b) in [
            ("rank", f(6), p.rank),
            ("keep", f(8), t.keep),
            ("wide", f(9), p.width()),
            ("grown", f(10), grown),
        ] {
            assert!((a - b).abs() < 1e-4, "{what} of plant {k}: {a} and {b}");
        }
    }
}
