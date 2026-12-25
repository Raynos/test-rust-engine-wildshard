//! On an edge between two spaces a pixel glows as the space of most of its samples does, in whatever order the zones
//! came. On this machine's own card; without one the test says so and passes.

use gpu::rows::Looks;
use wgpu::util::DeviceExt as _;

/// How strongly each of these averages glows, by looks.wgsl.
fn glows(looks: &Looks, alphas: &[f32]) -> Option<Vec<f32>> {
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).ok()?;
    let code = format!(
        "{}
        @group(0) @binding(0) var<uniform> ws_looks: array<vec4f, 37>;
        @group(0) @binding(1) var<storage, read_write> all: array<f32>;
        @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) at: vec3u) {{
          var number = ws_look_of(all[at.x]);
          if (number == LOOKS) {{ number = ws_nearest_look(all[at.x]); }}
          all[at.x] = ws_looks[number].y;
        }}",
        include_str!("../src/wgsl/looks.wgsl")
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
    let buffer = |contents: &[u8], usage| {
        device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: None,
            contents,
            usage: usage | wgpu::BufferUsages::COPY_SRC,
        })
    };
    let mut rows = looks.rows.to_vec();
    rows.resize(37, [0.0; 4]);
    let rows = buffer(bytemuck::cast_slice(&rows), wgpu::BufferUsages::UNIFORM);
    let all = buffer(bytemuck::cast_slice(alphas), wgpu::BufferUsages::STORAGE);
    let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: None,
        layout: &pipeline.get_bind_group_layout(0),
        entries: &[&rows, &all].map(|b| wgpu::BindGroupEntry {
            binding: (b == &all) as u32,
            resource: b.as_entire_binding(),
        }),
    });
    let back = device.create_buffer(&wgpu::BufferDescriptor {
        label: None,
        size: all.size(),
        usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    let mut encoder = device.create_command_encoder(&Default::default());
    {
        let mut pass = encoder.begin_compute_pass(&Default::default());
        pass.set_pipeline(&pipeline);
        pass.set_bind_group(0, &group, &[]);
        pass.dispatch_workgroups(alphas.len() as u32, 1, 1);
    }
    encoder.copy_buffer_to_buffer(&all, 0, &back, 0, all.size());
    queue.submit([encoder.finish()]);
    back.slice(..)
        .map_async(wgpu::MapMode::Read, |r| r.expect("map"));
    device
        .poll(wgpu::PollType::wait_indefinitely())
        .expect("poll");
    let bytes = back.slice(..).get_mapped_range().expect("mapped").to_vec();
    Some(bytemuck::cast_slice(&bytes).to_vec())
}

/// An average as the light picture keeps it, in 16 bits: eleven binary digits.
fn kept(average: f32) -> f32 {
    let step = (average.max(1.0).log2().floor() - 10.0).exp2();
    (average / step).round_ties_even() * step
}

/// Twelve spaces with a glow of their own each, whose files come in another order every time. On the edge between two of
/// them, with three of four samples in the first, the pixel glows as the first does. Before, one and the same edge
/// glowed weakly in one opening, rightly in the next and strongly in a third.
#[test]
fn an_edge_glows_alike_in_every_opening() {
    const SPACES: usize = 12;
    let glow = |space: usize| (space * 5) as f32 / 63.0;
    let edges: Vec<[usize; 2]> = (0..SPACES * SPACES)
        .map(|i| [i / SPACES, i % SPACES])
        .collect();
    let mut seen = vec![Vec::new(); edges.len()];
    let mut came: Vec<usize> = (0..SPACES).collect();
    let mut seed = 5u32;
    for _ in 0..12 {
        for i in (1..SPACES).rev() {
            seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            came.swap(i, (seed >> 8) as usize % (i + 1));
        }
        let mut looks = Looks::default();
        let mut code = [0.0; SPACES];
        for &space in &came {
            code[space] = looks.code(0, glow(space));
        }
        let alphas: Vec<f32> = edges
            .iter()
            .map(|&[a, b]| kept((3.0 * code[a] + code[b]) / 4.0))
            .collect();
        let Some(all) = glows(&looks, &alphas) else {
            eprintln!("no card here: not tested");
            return;
        };
        for (seen, glow) in seen.iter_mut().zip(all) {
            seen.push((glow * 63.0).round() as usize);
        }
    }
    let wrong: Vec<_> = edges
        .iter()
        .zip(&seen)
        .filter(|(edge, seen)| seen.iter().any(|&s| s != edge[0] * 5))
        .collect();
    let mut one = wrong.first().map_or(Vec::new(), |w| w.1.clone());
    one.sort_unstable();
    one.dedup();
    assert!(
        wrong.is_empty(),
        "{} of {} edges glow wrongly in some opening. The one between {:?} has glowed with {one:?}",
        wrong.len(),
        edges.len(),
        wrong[0].0
    );
}
