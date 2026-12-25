//! `ws_sunk` of `shade.wgsl`, run on this machine's own card: how a neighbour's deep sides go down into the sky of a
//! zone that is open below. Without a card the tests say so and pass.

use bytemuck::Zeroable as _;
use gpu::rows::FrameRow;
use wgpu::util::DeviceExt as _;

const SHADE: &str = include_str!("../src/wgsl/shade.wgsl");
const WORLD: &str = include_str!("../src/wgsl/world.wgsl");
const HELPERS: &str = include_str!("../../../packages/shader/prelude/helpers.wgsl");

/// From its first word to the brace that ends it.
fn part<'a>(code: &'a str, start: &str) -> &'a str {
    let at = code.find(start).unwrap_or_else(|| panic!("no {start}"));
    &code[at..at + code[at..].find("\n}").unwrap() + 2]
}

/// For each place, in metres of its zone, and how many metres west of that zone's edge the eye is. `home`: the cell that
/// the place is in. The open zone is in cell 7, -4.
fn sunk(share: f32, home: [i32; 2], asks: &[[f32; 4]]) -> Option<Vec<f32>> {
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).ok()?;
    let code = [
        "struct PixelIn { pos: vec3f, view: vec3f, dist: f32 }",
        part(WORLD, "struct Frame {"),
        HELPERS,
        "@group(0) @binding(0) var<uniform> ws_frame: Frame;",
        part(SHADE, "const SUNK_FROM"),
        "@group(0) @binding(1) var<storage, read> asks: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&asks)) { return; }
  let a = asks[id.x];
  let to = vec3f(-281.25 - a.w, a.y + 9.0, a.z * 0.5 + 20.0) - a.xyz;
  out[id.x] = ws_sunk(PixelIn(a.xyz, normalize(to), length(to)), vec2i(HOME));
}",
    ]
    .join("\n")
    .replace("HOME", &format!("{}, {}", home[0], home[1]));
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
    let mut frame = FrameRow::zeroed();
    frame.mist_eye[3] = share;
    (frame.right[3], frame.up[3]) = (7.0, -4.0);
    let holds = |contents: &[u8], usage| {
        device.create_buffer_init(&wgpu::util::BufferInitDescriptor { label: None, contents, usage })
    };
    let frame = holds(bytemuck::bytes_of(&frame), wgpu::BufferUsages::UNIFORM);
    let rows = holds(bytemuck::cast_slice(asks), wgpu::BufferUsages::STORAGE);
    // Whatever the shader leaves out is no share.
    let none = vec![-1.0f32; asks.len()];
    let out = wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC;
    let out = holds(bytemuck::cast_slice(&none), out);
    let back = device.create_buffer(&wgpu::BufferDescriptor {
        label: None,
        size: out.size(),
        usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: None,
        layout: &pipeline.get_bind_group_layout(0),
        entries: &[(0, &frame), (1, &rows), (2, &out)].map(|(binding, b)| wgpu::BindGroupEntry {
            binding,
            resource: b.as_entire_binding(),
        }),
    });
    let mut encoder = device.create_command_encoder(&Default::default());
    {
        let mut pass = encoder.begin_compute_pass(&Default::default());
        pass.set_pipeline(&pipeline);
        pass.set_bind_group(0, &group, &[]);
        pass.dispatch_workgroups((asks.len() as u32).div_ceil(64), 1, 1);
    }
    encoder.copy_buffer_to_buffer(&out, 0, &back, 0, out.size());
    queue.submit([encoder.finish()]);
    back.slice(..).map_async(wgpu::MapMode::Read, |r| r.unwrap());
    device.poll(wgpu::PollType::wait_indefinitely()).unwrap();
    let bytes = back.slice(..).get_mapped_range().unwrap().to_vec();
    Some(bytemuck::cast_slice(&bytes).to_vec())
}

/// Places all along the west side of a zone, at this height.
fn side(y: f32, outside: f32) -> Vec<[f32; 4]> {
    (-250..=250).map(|z| [-250.0, y, z as f32, outside]).collect()
}

fn each(share: f32, asks: &[[f32; 4]], check: impl Fn(&[f32; 4], f32)) {
    let Some(all) = sunk(share, NEXT, asks) else {
        return eprintln!("no graphics card here: nothing checked");
    };
    asks.iter().zip(all).for_each(|(a, s)| check(a, s));
}

const NEXT: [i32; 2] = [8, -4];

#[test]
fn a_wall_is_gone_from_close_by_as_well() {
    // Driftwood's stands 30.2 m behind the edge. Whoever falls past it is that near, in the zone that is open below,
    // on the edge, or already behind it.
    for outside in [300.0, 40.0, 5.0, 0.0, -4.0, -20.0, -30.0] {
        each(1.0, &side(-116.0, outside), |a, s| assert_eq!(s, 1.0, "{a:?}"));
    }
}

#[test]
fn the_open_zone_keeps_its_own_islands() {
    for outside in [300.0, 5.0, -30.0, -200.0] {
        let Some(all) = sunk(1.0, [7, -4], &side(-150.0, outside)) else { return };
        assert!(all.iter().all(|s| *s == 0.0), "seen from {outside}");
    }
}

#[test]
fn nothing_is_left_of_a_wall_at_its_foot() {
    // Driftwood's ends at -249, Sky Reach's own clouds lie at -238.
    for y in [-200.0, -220.0, -249.0] {
        each(1.0, &side(y, 300.0), |a, s| assert_eq!(s, 1.0, "{a:?}"));
    }
}

#[test]
fn down_to_the_foot_of_the_roads_everything_stays() {
    for y in [40.0, 0.0, -30.0, -60.0] {
        each(1.0, &side(y, 300.0), |a, s| assert_eq!(s, 0.0, "{a:?}"));
    }
}

#[test]
fn who_is_in_the_zone_itself_sees_all_of_it() {
    for y in [-60.0, -150.0, -249.0] {
        each(1.0, &side(y, -32.0), |a, s| assert_eq!(s, 0.0, "{a:?}"));
        each(1.0, &side(y, -200.0), |a, s| assert_eq!(s, 0.0, "{a:?}"));
    }
}

#[test]
fn it_comes_with_the_sky_that_is_open_below() {
    each(0.0, &side(-249.0, 300.0), |a, s| assert_eq!(s, 0.0, "{a:?}"));
    each(0.4, &side(-249.0, 300.0), |a, s| assert!((s - 0.4).abs() < 1e-5, "{a:?}: {s}"));
}

#[test]
fn it_has_no_edge_anywhere() {
    let down: Vec<_> = (0..=1000).map(|i| [-250.0, -50.0 - 0.2 * i as f32, 33.0, 300.0]).collect();
    let along: Vec<_> = (0..=1000).map(|i| [-250.0, -120.0, -100.0 + 0.2 * i as f32, 300.0]).collect();
    for asks in [down, along] {
        let Some(all) = sunk(1.0, NEXT, &asks) else { return };
        for (a, s) in asks.iter().zip(all.windows(2)) {
            assert!((s[1] - s[0]).abs() < 0.025, "{a:?}: from {} to {}", s[0], s[1]);
        }
    }
}
