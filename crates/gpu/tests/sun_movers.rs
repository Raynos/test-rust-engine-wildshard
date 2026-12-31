//! What stays out of the shadow picture, checked on this machine's own card; without one the tests say so and pass.
//! Things that move by themselves: the picture stays for seconds, so their shadow would stand still while they go on.
//! And zones that don't read it. Those without live shadows throw none, and those with another sun only from their rim: their
//! mountains would darken a neighbour's land up to the border.

use bytemuck::Zeroable;
use gpu::rows::{CellRow, EntryRow, FrameRow, PoolSizes};
use wgpu::util::DeviceExt as _;

const PAGE: usize = 4096;
const COPIES: u32 = 7;

/// The sun that the picture is drawn for: `View::sun_number`.
const SUN: u32 = 3;

/// Where the zone is that the page belongs to, into whose picture it throws shadows, and where the camera is.
#[derive(Clone, Copy)]
struct Zone {
    cell: [i32; 2],
    throws: u32,
    eye: [i32; 2],
    pos: [f32; 3],
}

const HOME: Zone = Zone { cell: [0, 0], throws: SUN, eye: [0, 0], pos: [0.0; 3] };

/// What the page holds: copies of models, or one cluster of the zone's own shape. Where all of it stands in the zone's cell, and
/// metres from its middle to its side.
#[derive(Clone, Copy)]
struct Holds {
    land: bool,
    at: [f32; 3],
    size: f32,
}

/// How many copies the cut takes from a page of them. `mover`: what carries it, -1 for the ground. `soft`: 1 for the
/// eye, -1 for the sun. The rest: see `Zone`.
fn takes(mover: i32, soft: f32, zone: Zone) -> Option<u32> {
    takes_of(Holds { land: false, at: [0.0; 3], size: 0.0 }, mover, soft, zone)
}

/// The same of anything. Land is one cluster.
fn takes_of(holds: Holds, mover: i32, soft: f32, zone: Zone) -> Option<u32> {
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let limits = adapter.limits();
    let wants = wgpu::DeviceDescriptor { required_limits: limits, ..Default::default() };
    let (device, queue) = pollster::block_on(adapter.request_device(&wants)).ok()?;
    let steps = gpu::wgsl::cut_steps(&PoolSizes::LAPTOP);
    let (entry, code) = steps.into_iter().find(|s| s.0 == "main").unwrap();
    let source = wgpu::ShaderSource::Wgsl(code.into());
    let module = device.create_shader_module(wgpu::ShaderModuleDescriptor { label: None, source });
    let pipeline = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
        label: None,
        layout: None,
        module: &module,
        entry_point: Some(entry),
        compilation_options: Default::default(),
        cache: None,
    });

    // Its planes are all 0, so everything is in view.
    let mut frame = FrameRow::zeroed();
    frame.counts[1] = 1;
    frame.soft[3] = soft;
    frame.sun[0][0] = SUN as f32;
    frame.cam_cell[..2].copy_from_slice(&zone.eye);
    frame.cam_pos[..3].copy_from_slice(&zone.pos);
    let mut page = vec![0u32; PAGE];
    page[3] = 1 << 16; // one run
    page[4] = 64; // where it is, in bytes
    page[7] = mover as u32;
    page[8] = 2; // copies of models
    page[17] = COPIES;
    page[4] |= 512 << 16; // and where the copies are
    for copy in page[128..].as_chunks_mut::<8>().0.iter_mut().take(COPIES as usize) {
        copy[..3].copy_from_slice(&holds.at.map(f32::to_bits));
        copy[5..7].copy_from_slice(&[0x3c00_3c00, 0x3c00]); // of size 1 each way
    }
    if holds.land {
        page[8] = 0;
        let [x, y, z] = holds.at;
        page[16..20].copy_from_slice(&[x, y, z, holds.size].map(f32::to_bits));
        page[30] = 99; // nothing finer stands in for it
    }
    let mut tables = vec![0u32; gpu::rows::TABLE_MODELS as usize + 8];
    // The ball round the only model.
    tables[gpu::rows::TABLE_MODELS as usize + 7] = holds.size.to_bits();
    let at = gpu::rows::TABLE_CELLS as usize;
    tables[at..][..size_of::<CellRow>() / 4].copy_from_slice(bytemuck::cast_slice(&[CellRow {
        cell: zone.cell,
        // With all else that a row says there, which must not be taken for a sun.
        open: CellRow::throws(zone.throws) | 0x3f_ffff,
        ..Default::default()
    }]));

    let buffer = |contents: &[u8], usage| {
        let usage = usage | wgpu::BufferUsages::COPY_SRC;
        device.create_buffer_init(&wgpu::util::BufferInitDescriptor { label: None, contents, usage })
    };
    let store = |words: &[u32]| buffer(bytemuck::cast_slice(words), wgpu::BufferUsages::STORAGE);
    let [clusters, copies] = [(); 2].map(|_| store(&[0; 8 + 128]));
    let next = if holds.land { clusters.clone() } else { copies.clone() };
    let all = [
        (0, buffer(bytemuck::bytes_of(&frame), wgpu::BufferUsages::UNIFORM)),
        (1, store(&page)),
        (3, store(&EntryRow([0; 4]).0)),
        (4, store(&tables)),
        (5, store(&[0; 64])),
        (6, store(&[0; 64])),
        (7, store(&[0; 256])),
        (8, clusters),
        (9, copies),
    ];
    let entries = all.iter().map(|(at, b)| wgpu::BindGroupEntry { binding: *at, resource: b.as_entire_binding() });
    let entries: Vec<_> = entries.collect();
    let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: None,
        layout: &pipeline.get_bind_group_layout(0),
        entries: &entries,
    });
    let cover = device.create_texture(&wgpu::TextureDescriptor {
        label: None,
        size: wgpu::Extent3d { width: 1, height: 1, depth_or_array_layers: 1 },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: wgpu::TextureFormat::R32Float,
        usage: wgpu::TextureUsages::TEXTURE_BINDING,
        view_formats: &[],
        texture_binding_view_dimension: None,
    });
    let cover = wgpu::BindingResource::TextureView(&cover.create_view(&Default::default()));
    let hidden = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: None,
        layout: &pipeline.get_bind_group_layout(1),
        entries: &[wgpu::BindGroupEntry { binding: 0, resource: cover }],
    });
    let back = device.create_buffer(&wgpu::BufferDescriptor {
        label: None,
        size: 32,
        usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    let mut encoder = device.create_command_encoder(&Default::default());
    {
        let mut pass = encoder.begin_compute_pass(&Default::default());
        pass.set_pipeline(&pipeline);
        pass.set_bind_group(0, &group, &[]);
        pass.set_bind_group(1, &hidden, &[]);
        pass.dispatch_workgroups(1, 1, 1);
    }
    encoder.copy_buffer_to_buffer(&next, 0, &back, 0, 32);
    queue.submit([encoder.finish()]);
    back.slice(..).map_async(wgpu::MapMode::Read, |r| r.expect("map"));
    device.poll(wgpu::PollType::wait_indefinitely()).expect("poll");
    let view = back.slice(..).get_mapped_range().expect("mapped");
    let words: Vec<u32> = bytemuck::pod_collect_to_vec(&view[..]);
    Some(words[3])
}

#[test]
fn what_moves_by_itself_throws_no_shadow() {
    let Some(still) = takes(-1, 1.0, HOME) else {
        println!("no card here");
        return;
    };
    assert_eq!(still, COPIES);
    assert_eq!(takes(-1, -1.0, HOME), Some(COPIES), "the sun sees what stands still");
    assert_eq!(takes(0, 1.0, HOME), Some(COPIES), "the eye sees what moves");
    assert_eq!(takes(0, -1.0, HOME), Some(0), "the sun doesn't");
}

/// At the border, with the eye on either side of it. `ws_sun` in entry.wgsl reads the picture for land with that very sun, and
/// whoever doesn't read it throws nothing into it from the middle of their zone. The rim: the next test.
#[test]
fn only_a_zone_with_the_same_sun_throws_shadows_on_its_neighbour() {
    let here = Zone { pos: [225.0, 14.0, 225.0], ..HOME };
    let beyond = Zone { eye: [0, 1], pos: [225.0, 14.0, -260.0], ..HOME };
    for eye in [here, beyond] {
        for (throws, falls) in [(0, 0), (SUN - 1, 0), (SUN + 1, 0), (1023, 0), (SUN, COPIES)] {
            let neighbour = Zone { cell: [0, 1], throws, ..eye };
            let Some(seen) = takes(-1, 1.0, neighbour) else {
                println!("no card here");
                return;
            };
            assert_eq!(seen, COPIES, "the eye sees the neighbour's things");
            assert_eq!(takes(-1, -1.0, neighbour), Some(falls), "a neighbour of sun {throws} in the picture of sun {SUN}");
        }
        assert_eq!(takes(-1, -1.0, eye), Some(COPIES), "the zone's own throw, wherever the eye is");
    }
}

/// The trees along the ring road stand in the zones on either side of it, and shade all of it: 31 m and nearer to the border whatever is
/// small, 23 m and nearer what is 8 m or more from its middle to its side. A cliff behind them doesn't.
#[test]
fn a_zone_with_another_sun_throws_shadows_only_from_its_rim() {
    let half = gpu::rows::CELL_METRES / 2.0;
    // Metres behind the border, its size, and whether it throws a shadow under the neighbour's sun.
    let small = [(5.0, 1.0, true), (29.0, 1.0, true), (31.0, 1.0, false), (120.0, 1.0, false)];
    let large = [(22.0, 8.0, true), (24.0, 8.0, false), (22.0, 40.0, true), (24.0, 40.0, false)];
    for land in [false, true] {
        let whole = if land { 1 } else { COPIES };
        for (n, (behind, size, throws)) in small.into_iter().chain(large).enumerate() {
            // At its four sides by turns.
            let out = if n % 2 == 0 { half - behind } else { behind - half };
            let at = if n % 4 < 2 { [out, 3.0, 40.0] } else { [40.0, 3.0, out] };
            let from = |sun, soft| takes_of(Holds { land, at, size }, -1, soft, Zone { cell: [0, 1], throws: sun, ..HOME });
            let Some(seen) = from(SUN + 1, 1.0) else {
                println!("no card here");
                return;
            };
            let what = format!("land {land}, {behind} m behind the border, {size} m wide, at {at:?}");
            assert_eq!(seen, whole, "the eye sees it: {what}");
            assert_eq!(from(SUN + 1, -1.0), Some(if throws { whole } else { 0 }), "under another sun: {what}");
            assert_eq!(from(SUN, -1.0), Some(whole), "under its own: {what}");
            assert_eq!(from(0, -1.0), Some(0), "without live shadows: {what}");
        }
    }
}
