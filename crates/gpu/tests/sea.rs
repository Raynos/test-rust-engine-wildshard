//! The sea of cloud of `sea.wgsl`, run on this machine's own card. Without one the tests say so and pass.

use bytemuck::cast_slice;
use glam::{Quat, Vec3};
use gpu::rows::{CELL_METRES, FrameRow, SkyView, View, ZoneRow};
use wgpu::util::DeviceExt as _;

const SEA: &str = include_str!("../src/wgsl/sea.wgsl");
const WORLD: &str = include_str!("../src/wgsl/world.wgsl");
const HELPERS: &str = include_str!("../../../packages/shader/prelude/helpers.wgsl");
/// As the world of all zones: from cell -40 to 40 both ways.
const LAND: ([i32; 2], [i32; 2]) = ([-40; 2], [40; 2]);
/// The end of the land, in metres of its last cell.
const EDGE: f32 = CELL_METRES / 2.0;

/// From its first word to the brace that ends it.
fn part<'a>(code: &'a str, start: &str) -> &'a str {
    let at = code.find(start).unwrap_or_else(|| panic!("no {start}"));
    &code[at..at + code[at..].find("\n}").unwrap() + 2]
}

/// What `sky.wgsl` makes of each direction, over a sky that tells its directions apart. Then the share of the sea.
fn seen(frame: &FrameRow, zone: &ZoneRow, ways: &[Vec3]) -> Option<Vec<[f32; 4]>> {
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).ok()?;
    let code = [
        part(WORLD, "struct Frame {"),
        part(WORLD, "struct ZoneRow {"),
        "const CELL = 562.5;\nconst PI = 3.14159265;\n@group(0) @binding(0) var<uniform> ws_frame: Frame;",
        HELPERS,
        SEA,
        "@group(0) @binding(1) var<storage, read> zone: ZoneRow;
@group(0) @binding(2) var<storage, read> ways: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&ways)) { return; }
  let looks = normalize(ways[id.x].xyz);
  var d = looks;
  let sea = ws_sea_share(looks);
  if (sea > 0.0) { d = ws_sea_level(looks, sea); }
  // `blend.x` puts towers onto the horizon.
  var sky = zone.sky_horizon.rgb * (1.0 + 0.2 * d + ws_frame.blend.x * step(0.5, fract(d.z * 9.0)));
  // As if it wasn't worked out.
  if (ws_sea_hides(looks, sea)) { sky = vec3f(1000.0); }
  out[id.x] = vec4f(ws_sea(sky, looks, sea, zone), sea);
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
    let holds = |contents: &[u8], usage| {
        device.create_buffer_init(&wgpu::util::BufferInitDescriptor { label: None, contents, usage })
    };
    let rows: Vec<[f32; 4]> = ways.iter().map(|w| w.extend(0.0).into()).collect();
    let size = 16 * ways.len() as u64;
    let buffer = |usage| {
        device.create_buffer(&wgpu::BufferDescriptor { label: None, size, usage, mapped_at_creation: false })
    };
    let frame = holds(bytemuck::bytes_of(frame), wgpu::BufferUsages::UNIFORM);
    let zone = holds(bytemuck::bytes_of(zone), wgpu::BufferUsages::STORAGE);
    let ways = holds(cast_slice(&rows), wgpu::BufferUsages::STORAGE);
    let out = buffer(wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC);
    let back = buffer(wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST);
    let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: None,
        layout: &pipeline.get_bind_group_layout(0),
        entries: &[(0, &frame), (1, &zone), (2, &ways), (3, &out)].map(|(binding, b)| {
            wgpu::BindGroupEntry { binding, resource: b.as_entire_binding() }
        }),
    });
    let mut encoder = device.create_command_encoder(&Default::default());
    {
        let mut pass = encoder.begin_compute_pass(&Default::default());
        pass.set_pipeline(&pipeline);
        pass.set_bind_group(0, &group, &[]);
        pass.dispatch_workgroups(rows.len().div_ceil(64) as u32, 1, 1);
    }
    encoder.copy_buffer_to_buffer(&out, 0, &back, 0, size);
    queue.submit([encoder.finish()]);
    back.slice(..).map_async(wgpu::MapMode::Read, |r| r.unwrap());
    device.poll(wgpu::PollType::wait_indefinitely()).unwrap();
    let bytes = back.slice(..).get_mapped_range().unwrap().to_vec();
    Some(cast_slice(&bytes).to_vec())
}

fn frame(cell: [i32; 2], pos: Vec3, time: f32) -> FrameRow {
    let view = View {
        cell,
        pos,
        rotation: Quat::IDENTITY,
        fov_y: 60f32.to_radians(),
        near: 0.1,
        skies: [SkyView::default(); 4],
        open: None,
        sky_look: 0.0,
        mist: None,
        small_sky: 0,
        time,
        blend: (0.0, 0.0),
        holes: None,
        sea: Some(LAND),
        show_missing: false,
        lose_near: false,
        reach: 1.0,
        soft: [0.0; 3],
        plants: (0.0, 0.0),
        test: (0, 0),
        crowns: 0,
        names: false,
        detail_from: Vec3::ZERO,
        hiding: false,
        sun: None,
        sun_always: false,
        sun_edge: 4096,
        high: 0.0,
    };
    view.row(3456, 1964)
}
/// On the eastern border of the world.
fn at_the_edge(up: f32) -> FrameRow {
    frame([40, 0], Vec3::new(EDGE - 0.6, up, 30.0), 100.0)
}

/// Light and sky as Driftwood has them, and as Glowfen has them at night.
fn driftwood() -> ZoneRow {
    ZoneRow {
        sun_dir: [0.66, 0.65, 0.36, 0.0],
        sun_col: [2.22, 2.04, 1.29, 1.0],
        sky_horizon: [0.58, 0.85, 0.97, 0.0],
        amb_up: [0.98, 0.78, 1.76, 0.0],
        ..Default::default()
    }
}
fn glowfen() -> ZoneRow {
    ZoneRow {
        sun_dir: [-0.28, 0.64, -0.71, 0.0],
        sun_col: [0.22, 0.3, 0.55, 1.15],
        sky_horizon: [0.01, 0.026, 0.07, 0.0],
        amb_up: [0.05, 0.11, 0.29, 0.0],
        ..Default::default()
    }
}

/// All ways round, from straight down to straight up.
fn all_round() -> Vec<Vec3> {
    let of = |i: usize| {
        let y = 1.0 - (i as f32 + 0.5) / 8192.0;
        let (turn, r) = (i as f32 * 2.399_963, (1.0 - y * y).max(0.0).sqrt());
        Vec3::new(r * turn.cos(), y, r * turn.sin())
    };
    (0..16384).map(of).collect()
}
/// Outwards over the eastern border, from the horizon down.
fn outwards() -> Vec<Vec3> {
    let of = |i: usize| Vec3::new(1.0, -((i / 128) as f32 * 0.008 + 0.001), (i % 128) as f32 / 64.0 - 1.0);
    (0..16384).map(of).collect()
}
fn apart(a: &[f32; 4], b: &[f32; 4]) -> f32 {
    (0..3).map(|k| (a[k] - b[k]).abs()).fold(0.0, f32::max)
}
fn worst(a: &[[f32; 4]], b: &[[f32; 4]]) -> f32 {
    a.iter().zip(b).map(|(a, b)| apart(a, b)).fold(0.0, f32::max)
}
const NO_CARD: &str = "no graphics card here: nothing checked";

#[test]
fn it_lies_only_where_the_land_has_ended() {
    let (ways, zone) = (all_round(), driftwood());
    let mut off = at_the_edge(300.0);
    off.cam_cell[3] = 0;
    let Some(plain) = seen(&off, &zone, &ways) else { return eprintln!("{NO_CARD}") };
    assert!(plain.iter().all(|p| p[3] == 0.0));
    for (up, all) in [(2.0, true), (300.0, true), (1000.0, true), (-26.5, false)] {
        let now = seen(&at_the_edge(up), &zone, &ways).unwrap();
        let mut there = 0;
        for ((d, p), was) in ways.iter().zip(&now).zip(&plain) {
            // Over the end of the land, 0.6 m away.
            let out = d.y < 0.0 && d.x > 0.0 && up + d.y * 0.6 / d.x > -0.9;
            if out && all {
                assert_eq!(p[3], 1.0, "none from {up} m towards {d}");
                there += 1;
            }
            // Other borders are kilometres away, close to the horizon.
            if d.y >= 0.0 || !all || (d.x < 0.0 && d.y < -0.2) {
                assert_eq!(p[3], 0.0, "from {up} m towards {d}");
                assert_eq!(p[..3], was[..3], "from {up} m towards {d}");
            }
        }
        assert!(!all || there > 3000, "only {there} from {up} m");
    }
}

#[test]
fn under_the_last_road_a_zones_own_sky_stays() {
    // In Sky Reach one looks down between the islands and out under the road, onto a sea that the zone has itself.
    let (ways, zone) = (all_round(), driftwood());
    let from = |up: f32| seen(&frame([40, 0], Vec3::new(EDGE - 200.0, up, 30.0), 100.0), &zone, &ways);
    let Some(over) = from(50.0) else { return eprintln!("{NO_CARD}") };
    let (mut above, mut below) = (0, 0);
    // Only looks that leave over the eastern border, not over one of the others.
    for (d, p) in ways.iter().zip(&over).filter(|(d, _)| d.x > 0.05 && d.y < 0.0) {
        let height = 50.0 + d.y * 200.0 / d.x;
        if height > -0.9 {
            assert_eq!(p[3], 1.0, "over the road towards {d}");
            above += 1;
        } else if height < -1.1 {
            assert_eq!(p[3], 0.0, "under the road towards {d}");
            below += 1;
        }
    }
    assert!(above > 100 && below > 1000, "{above} above, {below} below");
    let low = from(-20.0).unwrap();
    assert!(low.iter().all(|p| p[3] == 0.0), "a line through the sky below the roads");
}

#[test]
fn at_the_horizon_it_ends_in_the_sky() {
    let zone = driftwood();
    // One look after another, from a little above the horizon down.
    let ways: Vec<_> = (0..4000).map(|i| Vec3::new(1.0, 0.002 - i as f32 * 2e-5, 0.3)).collect();
    for up in [2.0, 300.0, 1000.0] {
        let Some(now) = seen(&at_the_edge(up), &zone, &ways) else { return eprintln!("{NO_CARD}") };
        let jump = now.windows(2).map(|w| apart(&w[0], &w[1])).fold(0.0, f32::max);
        assert!(jump < 0.01, "a line in the picture from {up} m: {jump}");
        assert!(now.last().unwrap()[3] == 1.0);
    }
}

#[test]
fn it_is_one_sea_for_all_zones() {
    let (ways, zone) = (outwards(), driftwood());
    // Just before and just behind the border between two cells: the same place in the world.
    let sides = [([40, 0], EDGE), ([40, 1], -EDGE)];
    let [a, b] = sides.map(|(cell, z)| seen(&frame(cell, Vec3::new(EDGE - 5.0, 300.0, z), 100.0), &zone, &ways));
    let (Some(a), Some(b)) = (a, b) else { return eprintln!("{NO_CARD}") };
    assert!(a.iter().all(|p| p[3] == 1.0));
    let off = worst(&a, &b);
    assert!(off < 0.004, "it jumps by {off}");
}

#[test]
fn it_neither_swims_nor_flickers() {
    let (ways, zone) = (outwards(), driftwood());
    for up in [2.0, 300.0, 1000.0] {
        let look = |up: f32, time: f32| seen(&frame([40, 0], Vec3::new(EDGE - 0.6, up, 30.0), time), &zone, &ways);
        let Some(now) = look(up, 100.0) else { return eprintln!("{NO_CARD}") };
        let next = look(up, 100.0 + 1.0 / 60.0).unwrap();
        assert!(worst(&now, &next) < 0.02, "a frame later, from {up} m: {}", worst(&now, &next));
        let step = look(up + 0.01, 100.0).unwrap();
        assert!(worst(&now, &step) < 0.02, "1 cm higher, from {up} m: {}", worst(&now, &step));
        // But it drifts.
        assert!(worst(&now, &look(up, 130.0).unwrap()) > 0.05, "it stands still, from {up} m");
    }
}

#[test]
fn what_stands_on_the_horizon_hangs_no_stripes_into_it() {
    let (ways, zone) = (outwards(), driftwood());
    let mut towers = at_the_edge(300.0);
    towers.blend[0] = -0.6;
    let Some(with) = seen(&towers, &zone, &ways) else { return eprintln!("{NO_CARD}") };
    let without = seen(&at_the_edge(300.0), &zone, &ways).unwrap();
    let mut on_the_horizon = 0.0f32;
    for ((d, a), b) in ways.iter().zip(&with).zip(&without) {
        let down = -d.normalize().y;
        assert!(down < 0.051 || apart(a, b) < 0.002, "a stripe towards {d}");
        on_the_horizon = on_the_horizon.max(apart(a, b));
    }
    assert!(on_the_horizon > 0.3, "it has to end in the sky");
}

#[test]
fn its_colours_are_those_of_the_zone() {
    let ways = outwards();
    let mid = |all: &[[f32; 4]], k: usize| all.iter().map(|p| p[k]).sum::<f32>() / all.len() as f32;
    let Some(day) = seen(&at_the_edge(300.0), &driftwood(), &ways) else { return eprintln!("{NO_CARD}") };
    assert!(mid(&day, 2) > 1.15 * mid(&day, 0), "white under Driftwood's blue sky");
    let greens = || day.iter().map(|p| p[1]);
    let (least, most) = (greens().fold(9.0, f32::min), greens().fold(0.0, f32::max));
    assert!(most - least > 0.15 && most < 1.6, "no heaps: {least} to {most}");
    let night = seen(&at_the_edge(300.0), &glowfen(), &ways).unwrap();
    assert!(night.iter().all(|p| p[2] < 0.35 && p[2] > 0.02), "too bright for Glowfen's night");
}
