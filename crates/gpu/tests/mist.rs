//! `ws_mist` of `shade.wgsl`, run on this machine's own card. Without one the tests say so and pass.

use bytemuck::Zeroable as _;
use gpu::rows::FrameRow;
use wgpu::util::DeviceExt as _;

const SHADE: &str = include_str!("../src/wgsl/shade.wgsl");
const WORLD: &str = include_str!("../src/wgsl/world.wgsl");
/// The first of the 16 x 16 cells. Not 0, and not the same both ways.
const FIRST: [i32; 2] = [-5, 7];
const SIDE: i32 = 16;
/// Far enough away, and high enough above the eye, for all the mist there is.
const FAR: f32 = 1000.0;
const HIGH: f32 = 0.5;
/// The cell whose byte is 255.
const WHOLE: usize = 254;

/// One pixel: the cell of its zone, metres away, and where it is from the place it was hidden from.
#[repr(C)]
#[derive(Clone, Copy, Debug, bytemuck::Pod, bytemuck::Zeroable)]
struct Ask {
    cell: [i32; 2],
    /// How far it rises above the eye for each metre of the way.
    rise: f32,
    dist: f32,
}

/// None is 0, and no two that stand near each other are the same.
fn byte(i: usize) -> u8 {
    (i % 255) as u8 + 1
}

fn cell(i: usize) -> [i32; 2] {
    let i = i as i32;
    [FIRST[0] + i % SIDE, FIRST[1] + i / SIDE]
}

/// From its first word to the brace that ends it.
fn part<'a>(code: &'a str, start: &str) -> &'a str {
    let at = code.find(start).unwrap_or_else(|| panic!("no {start}"));
    &code[at..at + code[at..].find("\n}").unwrap() + 2]
}

/// How much mist lies on each, seen from a camera that has gone this far from where it was hidden.
fn mist(asks: &[Ask], gone: [f32; 3]) -> Option<Vec<f32>> {
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).ok()?;
    let code = [
        "struct PixelIn { view: vec3f, dist: f32 }",
        part(WORLD, "struct Frame {"),
        part(SHADE, "fn ws_mist("),
        "struct Ask { cell: vec2i, rise: f32, dist: f32 }
@group(0) @binding(0) var<uniform> ws_frame: Frame;
@group(0) @binding(1) var<storage, read> asks: array<Ask>;
@group(0) @binding(2) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&asks)) { return; }
  let a = asks[id.x];
  let at = vec3f(sqrt(1.0 - a.rise * a.rise), a.rise, 0.0) * a.dist + ws_frame.mist_eye.xyz;
  let far = length(at);
  out[id.x] = ws_mist(a.cell, PixelIn(-at / max(far, 1e-6), far));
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
    let mut frame = FrameRow::zeroed();
    frame.mist_from = [FIRST[0], FIRST[1], 1, 0];
    frame.mist_eye = [-gone[0], -gone[1], -gone[2], 0.0];
    // As `Brain::mist` packs it.
    for i in 0..(SIDE * SIDE) as usize {
        frame.mist[i / 16][i / 4 % 4] |= u32::from(byte(i)) << (i % 4 * 8);
    }
    let filled = |contents: &[u8], usage| {
        device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: None,
            contents,
            usage,
        })
    };
    let frame = filled(bytemuck::bytes_of(&frame), wgpu::BufferUsages::UNIFORM);
    let rows = filled(bytemuck::cast_slice(asks), wgpu::BufferUsages::STORAGE);
    // Whatever the shader leaves out is no share.
    let none = vec![-1.0f32; asks.len()];
    let out = filled(
        bytemuck::cast_slice(&none),
        wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC,
    );
    let back = device.create_buffer(&wgpu::BufferDescriptor {
        label: None,
        size: out.size(),
        usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    let entries = [(0, &frame), (1, &rows), (2, &out)].map(|(binding, b)| wgpu::BindGroupEntry {
        binding,
        resource: b.as_entire_binding(),
    });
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
        pass.dispatch_workgroups((asks.len() as u32).div_ceil(64), 1, 1);
    }
    encoder.copy_buffer_to_buffer(&out, 0, &back, 0, out.size());
    queue.submit([encoder.finish()]);
    back.slice(..)
        .map_async(wgpu::MapMode::Read, |r| r.unwrap());
    device.poll(wgpu::PollType::wait_indefinitely()).unwrap();
    let bytes = back.slice(..).get_mapped_range().unwrap().to_vec();
    Some(bytemuck::cast_slice(&bytes).to_vec())
}

/// Runs them all, and hands each with its mist to `check`.
fn each(asks: &[Ask], check: impl Fn(&Ask, f32)) {
    let Some(all) = mist(asks, [0.0; 3]) else {
        return eprintln!("no graphics card here: nothing checked");
    };
    assert_eq!(all.len(), asks.len());
    asks.iter().zip(all).for_each(|(a, m)| check(a, m));
}

#[test]
fn every_cell_has_its_own_byte_and_there_is_none_outside() {
    let far = |cell| Ask {
        cell,
        rise: HIGH,
        dist: FAR,
    };
    let inside: Vec<Ask> = (0..(SIDE * SIDE) as usize).map(|i| far(cell(i))).collect();
    each(&inside, |a, m| {
        let [x, z] = [0, 1].map(|k| (a.cell[k] - FIRST[k]) as usize);
        let want = f32::from(byte(z * SIDE as usize + x)) / 255.0;
        assert!((m - want).abs() < 1e-6, "{a:?}: {m}, not {want}");
    });
    // All round the table, and so far off that a careless index would come back into it.
    let mut outside = Vec::new();
    for z in -SIDE - 1..=2 * SIDE {
        for x in -SIDE - 1..=2 * SIDE {
            if !(0..SIDE).contains(&x) || !(0..SIDE).contains(&z) {
                outside.push(far([FIRST[0] + x, FIRST[1] + z]));
            }
        }
    }
    outside.extend([[1 << 20, 0], [0, -(1 << 20)], [-(1 << 20), 1 << 20]].map(far));
    each(&outside, |a, m| assert_eq!(m, 0.0, "{a:?}"));
}

#[test]
fn near_by_and_below_the_eye_there_is_none() {
    let mut asks = Vec::new();
    for cell in [0, 17, WHOLE].map(cell) {
        for dist in [0.0, 1.0, 75.0, 149.0] {
            let rise = HIGH;
            asks.push(Ask { cell, rise, dist });
        }
        // It begins 0.01 below the level of the eye, not at it.
        for rise in [-1.0, -0.5, -0.1, -0.02, -0.0101] {
            let dist = FAR;
            asks.push(Ask { cell, rise, dist });
        }
    }
    each(&asks, |a, m| assert_eq!(m, 0.0, "{a:?}"));
}

/// Coming down, going up or flying away puts nothing into mist that was clear, and takes none away at once.
#[test]
fn it_stays_as_it_was_seen_from_the_start_wherever_one_flies() {
    let mut asks = Vec::new();
    for rise in [-0.3, 0.0, 0.004, 0.3] {
        for dist in [100.0, 180.0, 240.0, 900.0] {
            let cell = cell(WHOLE);
            asks.push(Ask { cell, rise, dist });
        }
    }
    let ways = [[0.0; 3], [0.0, -60.0, 0.0], [0.0, 200.0, 0.0], [-700.0, 30.0, 500.0]];
    let all: Option<Vec<_>> = ways.iter().map(|&gone| mist(&asks, gone)).collect();
    let Some(all) = all else {
        return eprintln!("no graphics card here: nothing checked");
    };
    for (gone, now) in ways.iter().zip(&all) {
        for ((a, was), m) in asks.iter().zip(&all[0]).zip(now) {
            assert!((m - was).abs() < 2e-3, "{a:?}, gone {gone:?}: {was}, then {m}");
        }
    }
}

#[test]
fn it_goes_over_smoothly() {
    const STEPS: usize = 1024;
    let whole = f32::from(byte(WHOLE)) / 255.0;
    let at =
        |i: usize, [from, to]: [f32; 2]| from + (to - from) * i as f32 / (STEPS - 1) as f32;
    let sweep = |ask: &dyn Fn(usize) -> Ask, share: f32| {
        let asks: Vec<Ask> = (0..STEPS).map(ask).collect();
        let Some(all) = mist(&asks, [0.0; 3]) else {
            return eprintln!("no graphics card here: nothing checked");
        };
        assert_eq!(all[0], 0.0);
        // A graphics card may round the last step up or down.
        let last = all[STEPS - 1];
        assert!((last - whole).abs() < 1e-6, "ends at {last}, not {whole}");
        // The steepest that a smoothstep gets is 1.5 of an even slope. The rest is for rounding.
        let most = whole * 1.5 * share / (STEPS - 1) as f32 * 1.02 + 1e-4;
        for (a, m) in asks.iter().zip(all.windows(2)) {
            assert!(
                m[1] >= m[0] - 1e-4 && m[1] - m[0] <= most,
                "{a:?}: from {} to {}",
                m[0],
                m[1]
            );
        }
        let between = all.iter().filter(|&&m| m > 0.0 && m < whole).count() as f32;
        assert!(between > 0.9 * STEPS as f32 / share, "only {between} steps");
    };
    let cell = cell(WHOLE);
    // From 150 to 300 m, and from 0.01 below the eye to 0.02 above it.
    let dist = |i| Ask {
        cell,
        rise: HIGH,
        dist: at(i, [100.0, 400.0]),
    };
    sweep(&dist, 300.0 / 150.0);
    let rise = |i| Ask {
        cell,
        rise: at(i, [-0.03, 0.06]),
        dist: FAR,
    };
    sweep(&rise, 0.09 / 0.03);
}
