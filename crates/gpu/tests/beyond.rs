//! `ws_beyond` of `shade.wgsl`, run on this machine's own card: the haze of a night zone on what stands past its border.
//! Without a card the tests say so and pass.

use bytemuck::Zeroable as _;
use glam::{Mat3, Vec3};
use gpu::rows::{CELL_METRES, FrameRow, SkyView, ZoneRow};
use wgpu::util::DeviceExt as _;

const SHADE: &str = include_str!("../src/wgsl/shade.wgsl");
const WORLD: &str = include_str!("../src/wgsl/world.wgsl");
const TOP: f32 = 120.0;
/// `ws_beyond` as it was in release 52, which worked everything out for each pixel, from the lists of all skies.
const BEFORE: &str = "fn ws_beyond(color: vec3f, p: PixelIn, z: ZoneRow) -> vec3f {
  if (ws_frame.up.w == 0.0) { return color; }
  let look = -p.view;
  let home = ws_frame.cam_pos.xz + look.xz * p.dist - p.pos.xz;
  let way = select(look.xz, vec2f(1e-6), abs(look.xz) < vec2f(1e-6));
  var gone = 0.0;
  var hazy = vec3f(0.0);   // the light of the haze, after exposure
  var clear = 0.0;         // how much of the sky shows,
  var brightest = 0.0;     // and how bright that may be
  for (var i = 0u; i < 4u; i++) {
    let haze = ws_frame.beyond[i];
    let middle = ws_frame.skies[i].zw;
    if (haze.x <= 0.0 || all(abs(home - middle) < vec2f(10.0))) { continue; }
    let eye = ws_frame.cam_pos.xz - middle;
    let a = (-CELL * 0.5 - eye) / way;
    let b = (CELL * 0.5 - eye) / way;
    let from_there = max(max(min(a.x, b.x), min(a.y, b.y)), 0.0);
    let to_there = min(min(max(a.x, b.x), max(a.y, b.y)), p.dist);
    if (to_there <= from_there) { continue; }
    let y0 = ws_frame.cam_pos.y + look.y * from_there;
    let y1 = ws_frame.cam_pos.y + look.y * to_there;
    let level = abs(y1 - y0) < 0.05;
    let thick = select((ws_haze_below(y1, haze.w) - ws_haze_below(y0, haze.w)) / select(y1 - y0, 1.0, level),
                       clamp(2.0 - 2.0 * y0 / haze.w, 0.0, 1.0), level);
    let depth = haze.y * max(0.0, (to_there - from_there) * thick - haze.z);
    let night = ws_zones[u32(ws_frame.skies[i].x)];
    let low = ws_low_fog(y0, y1, to_there - from_there, night.sky_zenith.w, night.sky_horizon.w);
    let left = ws_left(depth, low, night.amb_up.w);
    let part = haze.x * (1.0 - left);
    let sky = 1.0 - smoothstep(0.002, 0.015, left);
    let tint = ws_fog_color(p.view, night) * night.sun_col.w;
    gone += part;
    hazy += part * (1.0 - sky) * tint;
    clear += part * sky;
    brightest += part * sky * max(tint.r, max(tint.g, tint.b)) * max(2.0, 0.002 / max(left, 1e-6));
  }
  if (gone <= 0.0) { return color; }
  ws_gone = min(gone, 1.0);
  if (ws_adds) { return color * (1.0 - ws_gone); }
  let clip = ws_frame.view_proj * vec4f(look * p.dist, 1.0);
  let at = (vec2f(clip.x, -clip.y) / max(clip.w, 1e-6) * 0.5 + 0.5) * ws_frame.screen.xy;
  let sky = ws_sky_behind(at).rgb;
  let over = clear * max(sky.r, max(sky.g, sky.b)) / max(brightest, 1e-6);
  let shown = sky * clear / sqrt(sqrt(1.0 + min(over * over * over * over, 1e30)));
  return color * (1.0 - ws_gone) + (hazy + shown) / max(z.sun_col.w, 1e-6);
}";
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
    drawn(asks, zone, sky, share, adds, |code| code)
}

/// `text`: what becomes of the shader before the card gets it.
fn drawn(asks: &[Ask], zone: &ZoneRow, sky: [f32; 3], share: f32, adds: bool, text: impl Fn(String) -> String) -> Option<Vec<[f32; 4]>> {
    shown(asks, zone, sky, adds, text, false, |_| skies(zone, share))
}

/// As low graphics draw it.
fn low(asks: &[Ask], zone: &ZoneRow, sky: [f32; 3], share: f32, adds: bool) -> Option<Vec<[f32; 4]>> {
    shown(asks, zone, sky, adds, cheap, true, |_| skies(zone, share))
}

/// Another zone's sky comes first, as on the way out. The camera's cell isn't the night zone's.
fn skies(zone: &ZoneRow, share: f32) -> [SkyView; 4] {
    let mut skies = [SkyView { from: [CELL_METRES, 0.0], ..Default::default() }; 4];
    skies[1] = SkyView { space: 1, from: [CELL_METRES, -CELL_METRES], beyond: [share, zone.fog[3], zone.sun_dir[3], TOP], row: *zone, ..Default::default() };
    skies
}

/// `skies`: what the camera sees of them at each look.
fn shown(asks: &[Ask], zone: &ZoneRow, sky: [f32; 3], adds: bool, text: impl Fn(String) -> String, is_low: bool, skies: impl Fn(&Ask) -> [SkyView; 4]) -> Option<Vec<[f32; 4]>> {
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
@group(0) @binding(0) var<storage, read> given: array<Frame>;
@group(0) @binding(1) var<storage, read> asks: array<Ask>;
@group(0) @binding(2) var<storage, read_write> out: array<vec4f>;
@group(0) @binding(3) var<uniform> hazy: ZoneRow;
var<private> ws_zones: array<ZoneRow, 2>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {{
  if (id.x >= arrayLength(&asks)) {{ return; }}
  let a = asks[id.x];
  ws_frame = given[id.x];
  ws_zones[1] = hazy;
  let to = a.spot.xyz - a.eye.xyz;
  let far = length(to);
  var z: ZoneRow;
  z.sun_col.w = {EXPOSURE:?};
  let bare = vec3f({:?}, {:?}, {:?});
  let p = PixelIn(a.spot.xyz - vec3f(a.home.x, 0.0, a.home.y), -to / far, far, far);
  if (all(a.home == vec4f(0.0))) {{
    out[id.x] = vec4f(ws_own_fog(bare * z.sun_col.w / hazy.sun_col.w, p, hazy) * hazy.sun_col.w, ws_gone);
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
        "fn ws_haze_tone(p: PixelIn, z: ZoneRow) -> vec4f { return vec4f(1.0); }",
        part(SHADE, "fn ws_own_fog("),
        &main,
    ]
    .join("\n");
    let code = text(code);
    let module = device.create_shader_module(wgpu::ShaderModuleDescriptor { label: None, source: wgpu::ShaderSource::Wgsl(code.into()) });
    let pipeline = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
        label: None,
        layout: None,
        module: &module,
        entry_point: Some("main"),
        compilation_options: Default::default(),
        cache: None,
    });
    let frames: Vec<_> = asks
        .iter()
        .map(|a| {
            let mut frame = FrameRow::zeroed();
            frame.screen = [1920.0, 1080.0, 1.0 / 1920.0, 1.0 / 1080.0];
            frame.cam_pos = [a.eye[0] + CELL_METRES, a.eye[1], a.eye[2] - CELL_METRES, 0.0];
            frame.hazes(&skies(a));
            if is_low {
                frame.gives_sky(&skies(a));
            }
            // For `BEFORE`, which has both lists in one order.
            frame.skies[0] = [1.0, 0.0, CELL_METRES, -CELL_METRES];
            frame
        })
        .collect();
    let init = |contents: &[u8], usage| device.create_buffer_init(&wgpu::util::BufferInitDescriptor { label: None, contents, usage });
    let hazy = init(bytemuck::bytes_of(zone), wgpu::BufferUsages::UNIFORM);
    let (frames, given) = (init(bytemuck::cast_slice(&frames), wgpu::BufferUsages::STORAGE), init(bytemuck::cast_slice(asks), wgpu::BufferUsages::STORAGE));
    let size = asks.len() as u64 * 16;
    let buffer = |usage| device.create_buffer(&wgpu::BufferDescriptor { label: None, size, usage, mapped_at_creation: false });
    let out = buffer(wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC);
    let back = buffer(wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST);
    let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: None,
        layout: &pipeline.get_bind_group_layout(0),
        entries: &[(0, &frames), (1, &given), (2, &out), (3, &hazy)].map(|(binding, b)| wgpu::BindGroupEntry { binding, resource: b.as_entire_binding() }),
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

/// A light as the screen shows it, in its 256 steps: `aces` and `ws_final` of tone.wgsl.
fn on_screen(light: [f32; 3]) -> [f32; 3] {
    let a = Mat3::from_cols_array(&[0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777]);
    let b = Mat3::from_cols_array(&[1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602]);
    let v = a * (Vec3::from(light) / 0.6);
    let c = b * ((v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081));
    let srgb = |c: f32| if c <= 0.0031308 { c * 12.92 } else { 1.055 * c.powf(1.0 / 2.4) - 0.055 };
    c.to_array().map(|c| 256.0 * srgb(c.clamp(0.0, 1.0)))
}

/// What is the same for the whole picture is worked out once now, and the sky is only asked for where some of it shows. Nobody
/// sees that: a card may round the last digits another way when the steps stand in another order, and that is all. It shows most where
/// a look is all but level, for there the haze is a small difference divided by another. So the colours are compared as the screen
/// shows them, after the engine's curve, which is steepest near black. That is why one of the nights here has hardly any light.
#[test]
fn it_is_what_release_52_drew() {
    let was = |code: String| {
        let now = part(&code, "fn ws_beyond(").to_string();
        code.replace(&now, BEFORE)
    };
    let black = ZoneRow { fog: [0.002, 0.004, 0.008, 0.02], ..night() };
    let (mut hazy, mut worst, mut darkest) = (0, 0.0f32, f32::MAX);
    for (zone, sky) in [(night(), DISC), (day(), SKY), (black, [0.0, 0.002, 0.004]), (ZoneRow { amb_up: [0.0, 0.0, 0.0, 0.2], ..day() }, DISC)] {
        for (share, adds) in [(1.0, false), (0.3, false), (0.3, true)] {
            let Some(now) = beyond(&looks(), &zone, sky, share, adds) else {
                return eprintln!("no graphics card here: nothing checked");
            };
            let before = drawn(&looks(), &zone, sky, share, adds, was).unwrap();
            for (a, (now, before)) in looks().iter().zip(now.iter().zip(&before)) {
                let [new, old] = [now, before].map(|c| on_screen([c[0], c[1], c[2]]));
                let off = (0..3).map(|k| (new[k] - old[k]).abs()).fold(0.0, f32::max);
                assert!(off < 0.5, "{a:?}: {now:?}, not {before:?}, which is {off} steps of the screen");
                assert!((now[3] - before[3]).abs() < 1e-4, "{a:?}: {now:?}, not {before:?}");
                darkest = darkest.min(old[1]);
                worst = worst.max(off);
                hazy += (before[3] > 0.01) as u32;
            }
        }
    }
    eprintln!("the most that a look differs: {worst} of 256 steps; the darkest is at {darkest}");
    assert!(darkest < 5.0, "no look is dark: {darkest}");
    assert!(hazy > 5000, "only {hazy} looks have any haze");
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

/// The text of low graphics: `wgsl::with_cheap_haze`.
fn cheap(code: String) -> String {
    let less = gpu::wgsl::with_cheap_haze(&code);
    assert!(less != code);
    less
}

/// The haze of the zones that have one past their border, as their files say it, by name.
fn real() -> [(&'static str, ZoneRow); 3] {
    let dusk = ZoneRow {
        sun_col: [0.0, 0.0, 0.0, 0.58],
        fog: [0.48, 0.29, 0.31, 0.000_58],
        sun_fog: [0.66, 0.38, 0.29, 2.0],
        sky_zenith: [0.0, 0.0, 0.0, 3.545e-6],
        sky_horizon: [0.0, 0.0, 0.0, 46.0],
        sun_dir: [-0.8443, 0.248, 0.4749, 0.0],
        amb_up: [0.0, 0.0, 0.0, 0.14],
        ..Default::default()
    };
    let wood = ZoneRow { sun_dir: [0.4291, 0.5224, -0.7369, 0.0], sun_col: [0.0, 0.0, 0.0, 1.376], ..day() };
    let fen = ZoneRow { fog: [0.007, 0.018, 0.042, 0.02], ..night() };
    [("a misty wood", wood), ("a dusty evening", dusk), ("a fen at night", fen)]
}

/// Low graphics hide as much of what stands past the border as high ones, and in nearly the same colour while there is anything to
/// see of it. What is all but gone has the haze's colour in low graphics, and in high ones the sky's. Only the thick night, which
/// nothing is seen through, gives the sky back in low ones too.
#[test]
fn low_graphics_hide_as_much_past_the_border() {
    for (name, zone) in real() {
        for (share, adds) in [(1.0, false), (0.4, false), (1.0, true)] {
            let Some(whole) = beyond(&looks(), &zone, SKY, share, adds) else {
                return eprintln!("no graphics card here: nothing checked");
            };
            let cheap = low(&looks(), &zone, SKY, share, adds).unwrap();
            let (mut worst, mut sum, mut some, mut most_gone) = (0.0f32, 0.0, 0, 0.0f32);
            for (a, (low, whole)) in looks().iter().zip(cheap.iter().zip(&whole)) {
                if a.home == [0.0; 4] {
                    // The zone's own things have no haze of this kind, in low graphics neither.
                    assert_eq!(low.map(f32::to_bits), whole.map(f32::to_bits), "{name}, {a:?}");
                    continue;
                }
                assert!((low[3] - whole[3]).abs() < 0.02, "{name}, {a:?}: {low:?}, not {whole:?}");
                most_gone = most_gone.max((low[3] - whole[3]).abs());
                if whole[3] > 0.01 && (whole[3] < 0.985 * share || zone.fog[3] == 0.02) {
                    let [l, w] = [low, whole].map(|c| on_screen([c[0], c[1], c[2]]));
                    let off = (0..3).map(|k| (l[k] - w[k]).abs()).fold(0.0, f32::max);
                    (worst, sum, some) = (worst.max(off), sum + off, some + 1);
                }
            }
            eprintln!("{name}, share {share}, adds {adds}: {worst} of 256 steps at most, {} in the mean of {some} looks; gone differs by {most_gone}", sum / some as f32);
            assert!(some > 300 && worst < 16.0 && sum / (some as f32) < 3.0, "{name}: {worst}, {}", sum / some as f32);
        }
    }
}

/// Cliffs of the zones behind once stood in full colour behind a wood's misty trees. From the ground across the whole wood no more
/// than a few percent of them may stay, and at the border as much as of the zone's own last tree.
#[test]
fn a_cliff_far_past_the_border_is_gone_in_low_graphics_too() {
    let half = CELL_METRES * 0.5;
    for (name, zone) in real() {
        let cliffs: Vec<_> = (0..200).map(|i| ask([(i % 20) as f32 * 10.0 - 100.0, 2.0, half - 1.0], [i as f32 * 2.0 - 200.0, (i % 7) as f32 * 8.0, -half - 40.0 - i as f32], [0, -1])).collect();
        let Some(all) = low(&cliffs, &zone, SKY, 1.0, false) else {
            return eprintln!("no graphics card here: nothing checked");
        };
        let stays = |all: &[[f32; 4]]| all.iter().map(|v| 1.0 - v[3]).fold(0.0, f32::max);
        let (ours, high) = (stays(&all), stays(&beyond(&cliffs, &zone, SKY, 1.0, false).unwrap()));
        eprintln!("{name}: {ours} of a far cliff stays, in high graphics {high}");
        assert!(ours < high + 0.02, "{name}: {ours} of a far cliff stays, in high graphics {high}");
        // One zone is always clear enough to see across.
        assert!(ours < 0.05 || zone.amb_up[3] > 0.0, "{name}: {ours} of a far cliff stays");
        for far in [30.0, 100.0, 281.0, 460.0] {
            let eye = [20.0, 5.0, half - far];
            let two: Vec<_> = (0..40).map(|i| [i as f32 * 5.0 - 100.0, (i % 8) as f32 * 7.0]).flat_map(|[x, y]| [ask(eye, [x, y, half - 0.5], [0, 0]), ask(eye, [x, y, half + 0.5], [0, 1])]).collect();
            for (two, at) in low(&two, &zone, DISC, 1.0, false).unwrap().as_chunks::<2>().0.iter().zip(&two) {
                // What is all but gone in the thick night has the sky behind it, as in high graphics.
                let same = (0..3).all(|k| (two[0][k] - two[1][k]).abs() < 0.12);
                assert!(same || (zone.fog[3] == 0.02 && two[1][3] > 0.985), "{name}, {at:?}: {two:?}");
            }
        }
    }
}

/// On foot over the border between two hazy zones, in steps of half a metre: low graphics count both hazes there as high ones do,
/// each by its share. So a far cliff has at each step as much of its own colour as there, and nothing jumps that doesn't there.
#[test]
fn two_hazy_zones_go_over_into_each_other_in_low_graphics() {
    let half = CELL_METRES * 0.5;
    let from = 60.0;
    let steps = (from * 4.0) as usize;
    // An evening's sky would be many times as bright as the night's haze, so this is a night's.
    let sky = [0.01, 0.03, 0.08];
    for i in 0..3 {
        let ((name, one), (other, two)) = (real()[i], real()[(i + 1) % 3]);
        // From the first zone's middle to +x, where the second one lies.
        let eye = |k: usize| half - from + k as f32 * 0.5;
        // Something of a third zone that is seen across the first, across the second and along the border, and something of each.
        let spots: [([f32; 3], [i32; 2]); 7] = [
            ([-700.0, 60.0, 40.0], [-1, 0]),
            ([1300.0, 60.0, 40.0], [2, 0]),
            ([200.0, 60.0, -700.0], [0, -1]),
            ([400.0, 60.0, -700.0], [1, -1]),
            ([-200.0, 20.0, 30.0], [0, 0]),
            ([half + 100.0, 20.0, 30.0], [1, 0]),
            ([half + 480.0, 20.0, 30.0], [1, 0]),
        ];
        for (spot, home) in spots {
            let asks: Vec<_> = (0..=steps).map(|k| ask([eye(k), 2.0, 0.0], spot, home)).collect();
            // As `skies::across` has them.
            let views = |a: &Ask| {
                let t = ((half - (half - a.eye[0]).abs() - 250.0) / 62.5).clamp(0.0, 0.5);
                let near = t * t * (3.0 - 2.0 * t);
                let share = if a.eye[0] < half { [1.0 - near, near] } else { [near, 1.0 - near] };
                let mut all = [SkyView::default(); 4];
                for (k, (zone, share)) in [one, two].into_iter().zip(share).enumerate() {
                    all[k] = SkyView { from: [CELL_METRES * (1 + k) as f32, -CELL_METRES], beyond: [share, zone.fog[3], 0.0, TOP], row: zone, ..Default::default() };
                }
                all
            };
            // Without what the first zone's own things have of their own haze: that is the same in both.
            let bare = |code: String| code.replace("if (all(a.home == vec4f(0.0))) {", "if (false) {");
            let Some(all) = shown(&asks, &one, sky, false, |code| cheap(bare(code)), true, views) else {
                return eprintln!("no graphics card here: nothing checked");
            };
            let high = shown(&asks, &one, sky, false, bare, false, views).unwrap();
            let most = |all: &[[f32; 4]]| {
                let steps = all.windows(2).map(|w| {
                    let [a, b] = [w[0], w[1]].map(|c| on_screen([c[0], c[1], c[2]]));
                    (0..3).map(|k| (a[k] - b[k]).abs()).fold(0.0, f32::max)
                });
                steps.fold(0.0, f32::max)
            };
            let (ours, whole) = (most(&all), most(&high));
            let off = all.iter().zip(&high).map(|(a, b)| (b[3] - a[3]).abs()).fold(0.0, f32::max);
            eprintln!("{name} to {other}, {spot:?}: {ours} of 256 steps at once, in high graphics {whole}; as much haze within {off}");
            assert!(ours < whole + 6.0, "{name} to {other}, {spot:?}: {ours} at once, in high graphics {whole}");
            assert!(off < 0.02, "{name} to {other}, {spot:?}: {off} more or less haze than in high graphics");
        }
    }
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
    // Low graphics go the same way.
    for (asks, least) in [(&out, 0.0095), (&down, 0.07)] {
        let Some(all) = low(asks, &night(), SKY, 1.0, false) else {
            return eprintln!("no graphics card here: nothing checked");
        };
        let most = all.windows(2).map(|w| (w[1][3] - w[0][3]).abs()).fold(0.0, f32::max);
        assert!(most < least, "a step of {most} in low graphics");
    }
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
