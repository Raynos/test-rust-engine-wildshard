//! The haze of `shade.wgsl`, run on this machine's own card. Without one the tests say so and pass.

use gpu::rows::ZoneRow;
use wgpu::util::DeviceExt as _;

const SHADE: &str = include_str!("../src/wgsl/shade.wgsl");
const WORLD: &str = include_str!("../src/wgsl/world.wgsl");
/// `ws_fog` as it was before haze had a colour towards the sun.
const BEFORE: &str = "
fn before(color: vec3f, p: PixelIn, z: ZoneRow) -> vec3f {
  let depth = z.fog.w * max(0.0, p.air - z.sun_dir.w);
  let low = ws_low_fog(p.pos.y + p.view.y * p.air, p.pos.y, p.air, z.sky_zenith.w, z.sky_horizon.w);
  return mix(z.fog.rgb, color, max(exp(-depth * depth - low), z.amb_up.w));
}";
const LOOKS: u32 = 4096;

/// From its first word to the brace that ends it.
fn part<'a>(code: &'a str, start: &str) -> &'a str {
    let at = code.find(start).unwrap_or_else(|| panic!("no {start}"));
    &code[at..at + code[at..].find("\n}").unwrap() + 2]
}

/// For each zone and look: the haze as it is now, as it was, and its colour alone. The looks go all ways.
fn haze(zones: &[ZoneRow]) -> Option<Vec<[[f32; 4]; 4]>> {
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).ok()?;
    let code = [
        "struct PixelIn { pos: vec3f, view: vec3f, air: f32 }",
        part(WORLD, "struct ZoneRow {"),
        part(SHADE, "fn ws_low_fog("),
        part(SHADE, "fn ws_fog_color("),
        part(SHADE, "fn ws_left("),
        // Its own test is beyond.rs.
        "fn ws_beyond(color: vec3f, p: PixelIn, z: ZoneRow) -> vec3f { return color; }",
        "fn ws_haze_tone(p: PixelIn, z: ZoneRow) -> vec4f { return vec4f(1.0); }",
        part(SHADE, "fn ws_own_fog("),
        BEFORE,
        "struct Out { now: vec4f, was: vec4f, tint: vec4f, view: vec4f }
@group(0) @binding(0) var<storage, read> zones: array<ZoneRow>;
@group(0) @binding(1) var<storage, read_write> out: array<Out>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let k = f32(id.x) + 0.5;
  let y = 1.0 - k / 2048.0;
  let turn = k * 2.399963;
  let r = sqrt(max(1.0 - y * y, 0.0));
  let view = normalize(vec3f(r * cos(turn), y, r * sin(turn)));
  let p = PixelIn(vec3f(0.0, f32(id.x % 97u) * 3.0 - 40.0, 0.0), view, f32(id.x % 61u) * 40.0);
  let color = vec3f(fract(k * 0.37), fract(k * 0.61), fract(k * 0.83));
  let z = zones[id.y];
  out[id.y * 4096u + id.x] = Out(vec4f(ws_own_fog(color, p, z), 0.0), vec4f(before(color, p, z), 0.0),
                                 vec4f(ws_fog_color(view, z), 0.0), vec4f(view, 0.0));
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
    let rows = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
        label: None,
        contents: bytemuck::cast_slice(zones),
        usage: wgpu::BufferUsages::STORAGE,
    });
    let size = zones.len() as u64 * u64::from(LOOKS) * 64;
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
    let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: None,
        layout: &pipeline.get_bind_group_layout(0),
        entries: &[(0, &rows), (1, &out)].map(|(binding, b)| wgpu::BindGroupEntry {
            binding,
            resource: b.as_entire_binding(),
        }),
    });
    let mut encoder = device.create_command_encoder(&Default::default());
    {
        let mut pass = encoder.begin_compute_pass(&Default::default());
        pass.set_pipeline(&pipeline);
        pass.set_bind_group(0, &group, &[]);
        pass.dispatch_workgroups(LOOKS / 64, zones.len() as u32, 1);
    }
    encoder.copy_buffer_to_buffer(&out, 0, &back, 0, size);
    queue.submit([encoder.finish()]);
    back.slice(..)
        .map_async(wgpu::MapMode::Read, |r| r.unwrap());
    device.poll(wgpu::PollType::wait_indefinitely()).unwrap();
    let bytes = back.slice(..).get_mapped_range().unwrap().to_vec();
    Some(bytemuck::cast_slice(&bytes).to_vec())
}

fn zone(sun: [f32; 3], fog: [f32; 4], low: [f32; 2], most: f32, sun_fog: [f32; 4]) -> ZoneRow {
    ZoneRow {
        sun_dir: [sun[0], sun[1], sun[2], 0.0],
        sky_zenith: [0.0, 0.0, 0.0, low[0]],
        sky_horizon: [0.0, 0.0, 0.0, low[1]],
        amb_up: [0.0, 0.0, 0.0, 1.0 - most],
        fog,
        sun_fog,
        ..Default::default()
    }
}

const REACH_SUN: [f32; 3] = [0.95489, 0.23872, -0.17665];
/// Sky Reach's own haze, matched by the engine's.
fn sky_reach(sun_fog: [f32; 4]) -> ZoneRow {
    let fog = [0.387, 0.307, 0.572, 0.000_194];
    zone(REACH_SUN, fog, [0.000_79, 371.0], 0.797, sun_fog)
}

#[test]
fn a_zone_without_a_sun_colour_looks_as_before_to_the_bit() {
    let zones = [
        sky_reach([0.0; 4]),
        // A colour without a power says nothing either.
        sky_reach([1.0, 0.5, 0.3, 0.0]),
        zone([0.0; 3], [0.6, 0.7, 0.8, 0.01], [0.0; 2], 1.0, [0.0; 4]),
        ZoneRow::default(),
    ];
    let Some(all) = haze(&zones) else {
        return eprintln!("no graphics card here: nothing checked");
    };
    let bits = |v: [f32; 4]| v.map(f32::to_bits);
    for (i, [now, was, ..]) in all.iter().enumerate() {
        assert_eq!(
            bits(*now),
            bits(*was),
            "zone {}, look {i}",
            i / LOOKS as usize
        );
    }
    let hazy = all.iter().filter(|[now, ..]| now[0] > 0.0).count();
    assert!(hazy > 8000, "only {hazy} looks show anything");
}

#[test]
fn haze_turns_to_its_sun_colour_towards_the_sun() {
    // Pine Hollow's sun stands 31 degrees up; its room adds this much warm light to a haze.
    let up = 31f32.to_radians();
    let pine_sun = [up.cos(), up.sin(), 0.0];
    let (cool, warm) = ([0.55, 0.61, 0.60], [1.0, 0.62, 0.3]);
    let far = std::array::from_fn(|k| {
        if k < 3 {
            cool[k] + 0.623 * warm[k]
        } else {
            8.3
        }
    });
    let zones = [
        sky_reach([0.999, 0.499, 0.301, 2.96]),
        zone(
            pine_sun,
            [cool[0], cool[1], cool[2], 0.002],
            [0.0; 2],
            1.0,
            far,
        ),
    ];
    let Some(all) = haze(&zones) else {
        return eprintln!("no graphics card here: nothing checked");
    };
    let mut warmest = 0f32;
    for (i, [_, _, tint, view]) in all.iter().enumerate() {
        let z = &zones[i / LOOKS as usize];
        let toward = -(0..3).map(|k| view[k] * z.sun_dir[k]).sum::<f32>();
        let s = toward.max(0.0);
        for k in 0..3 {
            let want = z.fog[k] + (z.sun_fog[k] - z.fog[k]) * s.powf(z.sun_fog[3]);
            assert!(
                (tint[k] - want).abs() < 1e-4,
                "look {i}: {tint:?}, not {want}"
            );
            // The room's own formula, for whatever lies at or below the horizon.
            if i >= LOOKS as usize && view[1] >= 0.0 {
                let room = cool[k] + warm[k] * 1.15 * (0.5 * s.powi(8) + 0.8 * s.powi(32));
                assert!(
                    (tint[k] - room).abs() < 0.0015,
                    "look {i}: {tint:?}, not {room}"
                );
            }
        }
        warmest = warmest.max(tint[0]);
    }
    assert!(warmest > 0.99, "never looked at the sun: {warmest}");
}
