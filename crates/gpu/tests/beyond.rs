//! `ws_beyond` of `shade.wgsl`, run on this machine's own card: the haze of a night zone on what stands past its border.
//! Without a card the tests say so and pass.

use bytemuck::Zeroable as _;
use glam::Vec3;
use gpu::rows::{CELL_METRES, FrameRow, ZoneRow};
use wgpu::util::DeviceExt as _;

const SHADE: &str = include_str!("../src/wgsl/shade.wgsl");
const WORLD: &str = include_str!("../src/wgsl/world.wgsl");
const DENSITY: f32 = 0.02;
const TOP: f32 = 120.0;
const EXPOSURE: f32 = 1.6;
const SKY: [f32; 3] = [0.25, 0.5, 1.0];
const LIGHT: [f32; 3] = [3.0, 2.0, 1.0];

/// One pixel: the eye and the spot, in metres from the middle of the night zone, and the middle of the spot's own zone.
#[repr(C)]
#[derive(Clone, Copy, Debug, bytemuck::Pod, bytemuck::Zeroable)]
struct Ask {
    eye: [f32; 4],
    spot: [f32; 4],
    home: [f32; 4],
}

fn ask(eye: [f32; 3], spot: [f32; 3], home: [i32; 2]) -> Ask {
    let [x, z] = home.map(|k| k as f32 * CELL_METRES);
    let w = |v: [f32; 3]| [v[0], v[1], v[2], 0.0];
    Ask { eye: w(eye), spot: w(spot), home: [x, z, 0.0, 0.0] }
}

/// From its first word to the brace that ends it.
fn part<'a>(code: &'a str, start: &str) -> &'a str {
    let at = code.find(start).unwrap_or_else(|| panic!("no {start}"));
    &code[at..at + code[at..].find("\n}").unwrap() + 2]
}

/// The light after exposure, and how much of the pixel is sky. `share`: how much the night zone's haze counts.
fn beyond(asks: &[Ask], share: f32, adds: bool) -> Option<Vec<[f32; 4]>> {
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).ok()?;
    let main = format!(
        "const CELL = {CELL_METRES:?};
var<private> ws_gone: f32 = 0.0;
var<private> ws_adds: bool = {adds};
var<private> ws_frame: Frame;
fn ws_sky_behind(at: vec2f) -> vec4f {{ return vec4f({:?}, {:?}, {:?}, 1.0); }}
struct Ask {{ eye: vec4f, spot: vec4f, home: vec4f }}
@group(0) @binding(0) var<uniform> given: Frame;
@group(0) @binding(1) var<storage, read> asks: array<Ask>;
@group(0) @binding(2) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {{
  if (id.x >= arrayLength(&asks)) {{ return; }}
  let a = asks[id.x];
  ws_frame = given;
  // The camera's cell isn't the night zone's.
  ws_frame.cam_pos = vec4f(a.eye.x + CELL, a.eye.y, a.eye.z - CELL, 0.0);
  let to = a.spot.xyz - a.eye.xyz;
  let far = length(to);
  var z: ZoneRow;
  z.sun_col.w = {EXPOSURE:?};
  let light = ws_beyond(vec3f({:?}, {:?}, {:?}), PixelIn(a.spot.xyz - vec3f(a.home.x, 0.0, a.home.y), -to / far, far), z);
  out[id.x] = vec4f(light * z.sun_col.w, ws_gone);
}}",
        SKY[0], SKY[1], SKY[2], LIGHT[0], LIGHT[1], LIGHT[2],
    );
    let code = [
        "struct PixelIn { pos: vec3f, view: vec3f, dist: f32 }",
        part(WORLD, "struct Frame {"),
        part(WORLD, "struct ZoneRow {"),
        part(SHADE, "fn ws_haze_below("),
        part(SHADE, "fn ws_beyond("),
        &main,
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
    let mut frame = FrameRow::zeroed();
    frame.up[3] = (share > 0.0) as u32 as f32;
    frame.screen = [1920.0, 1080.0, 1.0 / 1920.0, 1.0 / 1080.0];
    // Another zone's sky comes first, as on the way out.
    frame.skies[0] = [0.0, 0.0, CELL_METRES, 0.0];
    frame.skies[1] = [1.0, 0.0, CELL_METRES, -CELL_METRES];
    frame.beyond[1] = [share, DENSITY, 0.0, TOP];
    let init = |contents: &[u8], usage| device.create_buffer_init(&wgpu::util::BufferInitDescriptor { label: None, contents, usage });
    let (frame, given) = (init(bytemuck::bytes_of(&frame), wgpu::BufferUsages::UNIFORM), init(bytemuck::cast_slice(asks), wgpu::BufferUsages::STORAGE));
    let size = asks.len() as u64 * 16;
    let buffer = |usage| device.create_buffer(&wgpu::BufferDescriptor { label: None, size, usage, mapped_at_creation: false });
    let out = buffer(wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC);
    let back = buffer(wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST);
    let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: None,
        layout: &pipeline.get_bind_group_layout(0),
        entries: &[(0, &frame), (1, &given), (2, &out)].map(|(binding, b)| wgpu::BindGroupEntry { binding, resource: b.as_entire_binding() }),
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
    back.slice(..).map_async(wgpu::MapMode::Read, |r| r.unwrap());
    device.poll(wgpu::PollType::wait_indefinitely()).unwrap();
    let bytes = back.slice(..).get_mapped_range().unwrap().to_vec();
    Some(bytemuck::cast_slice(&bytes).to_vec())
}

/// The same added up in 20,000 small steps, from what the words of architecture.md say.
fn slowly(a: &Ask, share: f32) -> f32 {
    if a.home == [0.0; 4] {
        return 0.0;
    }
    let [eye, spot] = [a.eye, a.spot].map(|v| Vec3::new(v[0], v[1], v[2]));
    let steps = 20_000;
    let mut metres = 0.0;
    for i in 0..steps {
        let p = eye.lerp(spot, (i as f32 + 0.5) / steps as f32);
        if p.x.abs().max(p.z.abs()) < CELL_METRES * 0.5 {
            metres += (2.0 - 2.0 * p.y / TOP).clamp(0.0, 1.0) as f64;
        }
    }
    let depth = DENSITY * (metres * eye.distance(spot) as f64 / steps as f64) as f32;
    share * (1.0 - (-depth * depth).exp())
}

/// Looks from all over a night zone, over it and beside it, at things past its border and inside.
fn looks() -> Vec<Ask> {
    let part = |i: usize, k: f32| (i as f32 * k).fract();
    (0..2000)
        .map(|i| {
            let eye = [(part(i, 0.618_034) - 0.5) * 760.0, 1.0 + part(i, 0.754_878) * 200.0, (part(i, 0.569_84) - 0.5) * 760.0];
            let home = [(i % 5) as i32 - 2, (i / 5 % 5) as i32 - 2];
            let at = |k: usize, r: f32| home[k] as f32 * CELL_METRES + (part(i, r) - 0.5) * 550.0;
            ask(eye, [at(0, 0.324_718), part(i, 0.138_65) * 180.0, at(1, 0.430_16)], home)
        })
        .collect()
}

#[test]
fn it_is_what_the_words_say() {
    let asks = looks();
    let Some(all) = beyond(&asks, 0.75, false) else {
        return eprintln!("no graphics card here: nothing checked");
    };
    let mut some = 0;
    for (a, got) in asks.iter().zip(&all) {
        let want = slowly(a, 0.75);
        assert!((got[3] - want).abs() < 0.003, "{a:?}: {got:?}, not {want}");
        some += (want > 0.01 && want < 0.74) as u32;
        for k in 0..3 {
            let light = LIGHT[k] * EXPOSURE * (1.0 - got[3]) + SKY[k] * got[3];
            assert!((got[k] - light).abs() < 1e-3, "{a:?}: {got:?}, not {light}");
        }
    }
    assert!(some > 200, "only {some} looks lie between nothing and all");
}

#[test]
fn a_view_without_such_a_zone_stays_the_same_to_the_bit() {
    let Some(all) = beyond(&looks(), 0.0, false) else {
        return eprintln!("no graphics card here: nothing checked");
    };
    let same = LIGHT.map(|l| (l * EXPOSURE).to_bits());
    assert!(all.iter().all(|v| [v[0], v[1], v[2]].map(f32::to_bits) == same && v[3] == 0.0));
}

#[test]
fn added_light_only_gets_less() {
    let asks = looks();
    let Some(all) = beyond(&asks, 1.0, true) else {
        return eprintln!("no graphics card here: nothing checked");
    };
    for v in &all {
        assert!((0..3).all(|k| (v[k] - LIGHT[k] * EXPOSURE * (1.0 - v[3])).abs() < 1e-3), "{v:?}");
    }
}

/// In steps of half a metre: out over the border on foot, and down from high above into the haze.
#[test]
fn nothing_jumps_on_the_way() {
    let half = CELL_METRES * 0.5;
    let out: Vec<_> = (0..1400).map(|i| ask([3.0, 2.0, i as f32 * 0.5 - 350.0], [40.0, 60.0, -800.0], [0, -1])).collect();
    let down: Vec<_> = (0..600).map(|i| ask([0.0, 300.0 - i as f32 * 0.5, 100.0], [40.0, 90.0, -800.0], [0, -1])).collect();
    let mut ways = Vec::new();
    // The curve itself is steepest at 0.0086 for half a metre on foot. Down through the top of the haze it is faster: all of it comes
    // within some 15 m of height, as out of a cloud.
    for (asks, least) in [(&out, 0.0095), (&down, 0.07)] {
        let Some(all) = beyond(asks, 1.0, false) else {
            return eprintln!("no graphics card here: nothing checked");
        };
        let most = all.windows(2).map(|w| (w[1][3] - w[0][3]).abs()).fold(0.0, f32::max);
        assert!(most < least, "a step of {most}");
        ways.push(all);
    }
    let on_foot = |z: f32| ways[0][((z + 350.0) * 2.0) as usize][3];
    assert_eq!((on_foot(-350.0), on_foot(-half - 1.0)), (0.0, 0.0));
    assert!(on_foot(-half + 20.0) < 0.2 && on_foot(-half + 100.0) > 0.97 && on_foot(200.0) > 0.999);
    // From high above one sees the land beyond, and down in the haze nothing of it.
    assert!(ways[1][0][3] < 0.05 && ways[1][599][3] > 0.999, "{:?} {:?}", ways[1][0], ways[1][599]);
}
