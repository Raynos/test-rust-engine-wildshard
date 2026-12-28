//! `ws_beyond` of `shade.wgsl`, run on this machine's own card: the haze of a night zone on what stands past its border.
//! Without a card the tests say so and pass.

use bytemuck::Zeroable as _;
use glam::Vec3;
use gpu::rows::{CELL_METRES, FrameRow, ZoneRow};
use wgpu::util::DeviceExt as _;

const SHADE: &str = include_str!("../src/wgsl/shade.wgsl");
const WORLD: &str = include_str!("../src/wgsl/world.wgsl");
const TOP: f32 = 120.0;
/// What stands past the border: its zone's exposure, and its light before that.
const EXPOSURE: f32 = 1.6;
const LIGHT: [f32; 3] = [3.0, 2.0, 1.0];
/// The sky behind, after exposure: an evening's, and the disc of a sun.
const SKY: [f32; 3] = [0.25, 0.5, 1.0];
const DISC: [f32; 3] = [60.0, 40.0, 20.0];

/// Thick haze that is the same everywhere.
fn night() -> ZoneRow {
    ZoneRow { sun_col: [0.0, 0.0, 0.0, 1.15], fog: [0.1, 0.2, 0.4, 0.02], ..Default::default() }
}

/// A thinner one by day, with more of it in the valleys and warm towards the sun.
fn day() -> ZoneRow {
    let mut z = ZoneRow { sun_col: [0.0, 0.0, 0.0, 1.36], fog: [0.55, 0.61, 0.6, 0.0024], sun_fog: [1.89, 1.44, 1.0, 15.0], ..Default::default() };
    (z.sky_zenith[3], z.sky_horizon[3]) = (0.004_26, 50.0);
    z.sun_dir = [0.0, 31f32.to_radians().sin(), 31f32.to_radians().cos(), 0.0];
    z
}

/// One pixel: the eye and the spot, in metres from the middle of the zone with the haze, and the middle of the spot's own zone.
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

/// The light after exposure, and how much of the pixel is haze or sky. `share`: how much the zone's haze counts. What is that
/// zone's own has the same light and goes through `ws_fog` alone.
fn beyond(asks: &[Ask], zone: &ZoneRow, sky: [f32; 3], share: f32, adds: bool) -> Option<Vec<[f32; 4]>> {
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
@group(0) @binding(3) var<uniform> hazy: ZoneRow;
var<private> ws_zones: array<ZoneRow, 2>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {{
  if (id.x >= arrayLength(&asks)) {{ return; }}
  let a = asks[id.x];
  ws_frame = given;
  ws_zones[1] = hazy;
  // The camera's cell isn't the night zone's.
  ws_frame.cam_pos = vec4f(a.eye.x + CELL, a.eye.y, a.eye.z - CELL, 0.0);
  let to = a.spot.xyz - a.eye.xyz;
  let far = length(to);
  var z: ZoneRow;
  z.sun_col.w = {EXPOSURE:?};
  let bare = vec3f({:?}, {:?}, {:?});
  let p = PixelIn(a.spot.xyz - vec3f(a.home.x, 0.0, a.home.y), -to / far, far, far);
  if (all(a.home == vec4f(0.0))) {{
    out[id.x] = vec4f(ws_fog(bare * z.sun_col.w / hazy.sun_col.w, p, hazy) * hazy.sun_col.w, ws_gone);
  }} else {{
    out[id.x] = vec4f(ws_beyond(bare, p, z) * z.sun_col.w, ws_gone);
  }}
}}",
        sky[0], sky[1], sky[2], LIGHT[0], LIGHT[1], LIGHT[2],
    );
    let code = [
        "struct PixelIn { pos: vec3f, view: vec3f, dist: f32, air: f32 }",
        part(WORLD, "struct Frame {"),
        part(WORLD, "struct ZoneRow {"),
        part(SHADE, "fn ws_low_fog("),
        part(SHADE, "fn ws_fog_color("),
        part(SHADE, "fn ws_haze_below("),
        part(SHADE, "fn ws_left("),
        part(SHADE, "fn ws_beyond("),
        part(SHADE, "fn ws_fog("),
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
    frame.beyond[1] = [share, zone.fog[3], zone.sun_dir[3], TOP];
    let init = |contents: &[u8], usage| device.create_buffer_init(&wgpu::util::BufferInitDescriptor { label: None, contents, usage });
    let hazy = init(bytemuck::bytes_of(zone), wgpu::BufferUsages::UNIFORM);
    let (frame, given) = (init(bytemuck::bytes_of(&frame), wgpu::BufferUsages::UNIFORM), init(bytemuck::cast_slice(asks), wgpu::BufferUsages::STORAGE));
    let size = asks.len() as u64 * 16;
    let buffer = |usage| device.create_buffer(&wgpu::BufferDescriptor { label: None, size, usage, mapped_at_creation: false });
    let out = buffer(wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC);
    let back = buffer(wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST);
    let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: None,
        layout: &pipeline.get_bind_group_layout(0),
        entries: &[(0, &frame), (1, &given), (2, &out), (3, &hazy)].map(|(binding, b)| wgpu::BindGroupEntry { binding, resource: b.as_entire_binding() }),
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

/// How much still shows through the haze, added up in 20,000 small steps from what the words of architecture.md say.
fn left(a: &Ask, zone: &ZoneRow) -> f32 {
    let [eye, spot] = [a.eye, a.spot].map(|v| Vec3::new(v[0], v[1], v[2]));
    let own = a.home == [0.0; 4];
    let steps = 20_000;
    let (mut metres, mut low) = (0.0f64, 0.0f64);
    for i in 0..steps {
        let p = eye.lerp(spot, (i as f32 + 0.5) / steps as f32);
        if own || p.x.abs().max(p.z.abs()) < CELL_METRES * 0.5 {
            // A zone's own things have all of it up to their own height.
            metres += if own { 1.0 } else { (2.0 - 2.0 * p.y / TOP).clamp(0.0, 1.0) as f64 };
            low += (-p.y / zone.sky_horizon[3].max(1.0)).exp() as f64;
        }
    }
    let step = eye.distance(spot) as f64 / steps as f64;
    let depth = zone.fog[3] as f64 * (metres * step - zone.sun_dir[3] as f64).max(0.0);
    (-depth * depth - zone.sky_zenith[3] as f64 * low * step).exp().max(zone.amb_up[3] as f64) as f32
}

/// What `beyond` should give, by the words of architecture.md.
fn words(a: &Ask, zone: &ZoneRow, sky: [f32; 3], share: f32) -> [f32; 4] {
    let left = left(a, zone);
    let look = Vec3::new(a.spot[0] - a.eye[0], a.spot[1] - a.eye[1], a.spot[2] - a.eye[2]).normalize();
    let toward = look.dot(Vec3::from_slice(&zone.sun_dir[..3])).max(0.0).powf(zone.sun_fog[3]);
    let warm = if zone.sun_fog[3] > 0.0 { toward } else { 0.0 };
    let haze: [f32; 3] = std::array::from_fn(|k| (zone.fog[k] + (zone.sun_fog[k] - zone.fog[k]) * warm) * zone.sun_col[3]);
    if a.home == [0.0; 4] {
        let [r, g, b] = std::array::from_fn(|k| LIGHT[k] * EXPOSURE * left + haze[k] * (1.0 - left));
        return [r, g, b, 0.0];
    }
    let most = |c: [f32; 3]| c[0].max(c[1]).max(c[2]);
    let t = ((left - 0.002) / 0.013).clamp(0.0, 1.0);
    let clear = 1.0 - t * t * (3.0 - 2.0 * t);
    // Bent and not cut off: below half of the most it may be it stays as it is within 2 in 100.
    let over = most(sky) / (most(haze) * (0.002 / left.max(1e-6)).max(2.0));
    let held = (1.0 + over.powi(4)).powf(-0.25);
    let part = share * (1.0 - left);
    let [r, g, b] = std::array::from_fn(|k| LIGHT[k] * EXPOSURE * (1.0 - part) + part * (haze[k] * (1.0 - clear) + sky[k] * held * clear));
    [r, g, b, part]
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
    let (mut some, mut held) = (0, 0);
    for (zone, sky) in [(night(), SKY), (night(), DISC), (day(), DISC), (ZoneRow { amb_up: [0.0, 0.0, 0.0, 0.2], ..day() }, SKY)] {
        let Some(all) = beyond(&asks, &zone, sky, 0.75, false) else {
            return eprintln!("no graphics card here: nothing checked");
        };
        for (a, got) in asks.iter().zip(&all) {
            let want = words(a, &zone, sky, 0.75);
            assert!((got[3] - want[3]).abs() < 0.003, "{a:?}: {got:?}, not {want:?}");
            for k in 0..3 {
                assert!((got[k] - want[k]).abs() < 0.02 * (1.0 + want[k]), "{a:?}: {got:?}, not {want:?}");
            }
            some += (want[3] > 0.01 && want[3] < 0.74) as u32;
            held += (sky == DISC && want[3] > 0.7 && want[0] < 3.0) as u32;
        }
    }
    assert!(some > 800, "only {some} looks lie between nothing and all");
    assert!(held > 100, "only {held} looks have something hazy before the sun");
}

/// The zone's last tree and the neighbour's first one, a metre apart across the border, from near and far.
#[test]
fn both_sides_of_the_border_look_alike() {
    let border = CELL_METRES * 0.5;
    for zone in [night(), day()] {
        for far in [30.0, 100.0, 281.0, 460.0] {
            let eye = [20.0, 5.0, border - far];
            let asks: Vec<_> = (0..40).map(|i| [i as f32 * 5.0 - 100.0, (i % 8) as f32 * 7.0]).flat_map(|[x, y]| [ask(eye, [x, y, border - 0.5], [0, 0]), ask(eye, [x, y, border + 0.5], [0, 1])]).collect();
            // With the sun right behind them.
            let Some(all) = beyond(&asks, &zone, DISC, 1.0, false) else {
                return eprintln!("no graphics card here: nothing checked");
            };
            for (two, at) in all.as_chunks::<2>().0.iter().zip(asks.as_chunks::<2>().0) {
                // What is all but gone has the sky behind it, on both sides: there the picture shows no thing any more.
                if two[1][3] < 0.985 {
                    assert!((0..3).all(|k| (two[0][k] - two[1][k]).abs() < 0.05), "{:?}: {two:?}", at[0]);
                }
            }
        }
    }
}

/// The disc never shines through what is still there, and is whole where nothing is left.
#[test]
fn the_sun_stays_behind_what_stands_there() {
    let far = |z: f32| ask([0.0, 2.0, z], [0.0, 60.0, 800.0], [0, 1]);
    let border = CELL_METRES * 0.5;
    let asks: Vec<_> = (0..560).map(|i| far(border - i as f32)).collect();
    for zone in [night(), day()] {
        let Some(all) = beyond(&asks, &zone, DISC, 1.0, false) else {
            return eprintln!("no graphics card here: nothing checked");
        };
        let haze = zone.fog[0].max(zone.sun_fog[0]).max(zone.fog[2]) * zone.sun_col[3];
        for v in all.iter().filter(|v| v[3] < 0.998) {
            assert!(v[0] < LIGHT[0] * EXPOSURE * (1.0 - v[3]) + 2.0 * haze + 0.01, "{v:?}");
        }
        if zone.fog[3] == night().fog[3] {
            assert!((0..3).all(|k| (all[300][k] - DISC[k]).abs() < 1e-3), "{:?}", all[300]);
        }
    }
}

#[test]
fn a_view_without_such_a_zone_stays_the_same_to_the_bit() {
    let Some(all) = beyond(&looks(), &day(), DISC, 0.0, false) else {
        return eprintln!("no graphics card here: nothing checked");
    };
    let same = LIGHT.map(|l| (l * EXPOSURE).to_bits());
    let others = looks().into_iter().zip(all).filter(|(a, _)| a.home != [0.0; 4]);
    assert!(others.into_iter().all(|(_, v)| [v[0], v[1], v[2]].map(f32::to_bits) == same && v[3] == 0.0));
}

#[test]
fn added_light_only_gets_less() {
    let asks = looks();
    let Some(all) = beyond(&asks, &night(), SKY, 1.0, true) else {
        return eprintln!("no graphics card here: nothing checked");
    };
    for (_, v) in asks.iter().zip(&all).filter(|(a, _)| a.home != [0.0; 4]) {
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
        let Some(all) = beyond(asks, &night(), SKY, 1.0, false) else {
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
