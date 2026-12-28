//! On an edge between two spaces a pixel glows as the space of most of its samples does, in whatever order the zones
//! came. On this machine's own card; without one the test says so and passes.

use gpu::rows::Looks;
use wgpu::util::DeviceExt as _;

/// How strongly each of these averages glows, by looks.wgsl.
fn glows(looks: &Looks, alphas: &[f32]) -> Option<Vec<f32>> {
    let glow = "var number = ws_look_of(a); if (number == LOOKS) { number = ws_nearest_look(a); } all[at.x] = ws_looks[number].y;";
    asked(looks, alphas, glow)
}

/// What looks.wgsl makes of each of these numbers `a`.
fn asked(looks: &Looks, alphas: &[f32], what: &str) -> Option<Vec<f32>> {
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).ok()?;
    let code = format!(
        "{}
        @group(0) @binding(0) var<uniform> ws_looks: array<vec4f, 37>;
        @group(0) @binding(1) var<storage, read_write> all: array<f32>;
        @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) at: vec3u) {{
          let a = select(all[at.x], ws_looks[0].x, at.y > 0u);   // whatever `what` asks, the rows are used
          {what}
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

/// A pixel partly gone into haze: `ws_look_here` writes the number of its own look and the sky's share below zero, every one is
/// exact in 16 bits, is no code, and comes back. Halfway between two shares of one look is the share between them.
#[test]
fn two_looks_in_one_pixel_come_back() {
    let written = |number: u32, share: u32| -2048.0 - 2.0 * (number * 32 + share) as f32;
    let all: Vec<_> = (0..32).flat_map(|number| (1..32).map(move |share| (number, share))).collect();
    let mut alphas: Vec<f32> = all.iter().map(|&(number, share)| written(number, share)).collect();
    assert!(alphas.iter().all(|a| *a > -4096.0 && *a <= -2048.0 && a % 2.0 == 0.0));
    let first_half = alphas.len();
    alphas.extend((0..32).map(|number| (written(number, 10) + written(number, 11)) / 2.0));
    let looks = Looks::default();
    let says = "all[at.x] = select(-1.0, f32(ws_mixed_own(a)) + ws_mixed_sky(a) * 0.5, ws_look_of(a) == LOOKS && ws_is_mixed(a));";
    let Some(said) = asked(&looks, &alphas, says) else {
        eprintln!("no card here: not tested");
        return;
    };
    for (&(number, share), said) in all.iter().zip(&said) {
        let want = number as f32 + share as f32 / 62.0;
        assert!((said - want).abs() < 1e-4, "look {number}, share {share}: {said}, not {want}");
    }
    for (number, said) in said[first_half..].iter().enumerate() {
        assert!((said - number as f32 - 10.5 / 62.0).abs() < 1e-4, "halfway in look {number}: {said}");
    }
    // What stands in a zone's row, an average of codes or nothing is never such a number.
    let none = asked(&looks, &[0.0, 781.0, 3.25, 1.0, -1.0, -2047.0, -4096.0], "all[at.x] = f32(ws_is_mixed(a));");
    assert_eq!(none.unwrap(), [0.0; 7]);
}
