//! Things that move by themselves stay out of the shadow picture, checked on this machine's own card. Without one the
//! test says so and passes. The picture stays for seconds, so their shadow would stand still while they go on.

use bytemuck::Zeroable;
use gpu::rows::{CellRow, EntryRow, FrameRow, PoolSizes};
use wgpu::util::DeviceExt as _;

const PAGE: usize = 4096;
const COPIES: u32 = 7;

/// How many copies the cut takes from a page of them. `mover`: what carries it, -1 for the ground. `soft`: 1 for the
/// eye, -1 for the sun.
fn takes(mover: i32, soft: f32) -> Option<u32> {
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
    let mut page = vec![0u32; PAGE];
    page[3] = 1 << 16; // one run
    page[4] = 64; // where it is, in bytes
    page[7] = mover as u32;
    page[8] = 2; // copies of models
    page[17] = COPIES;
    let mut tables = vec![0u32; 1 << 14];
    let at = gpu::rows::TABLE_CELLS as usize;
    tables[at..][..size_of::<CellRow>() / 4].copy_from_slice(bytemuck::cast_slice(&[CellRow::default()]));

    let buffer = |contents: &[u8], usage| {
        let usage = usage | wgpu::BufferUsages::COPY_SRC;
        device.create_buffer_init(&wgpu::util::BufferInitDescriptor { label: None, contents, usage })
    };
    let store = |words: &[u32]| buffer(bytemuck::cast_slice(words), wgpu::BufferUsages::STORAGE);
    let next = store(&[0; 8 + 128]);
    let mut all = vec![
        (0, buffer(bytemuck::bytes_of(&frame), wgpu::BufferUsages::UNIFORM)),
        (1, store(&page)),
        (3, store(&EntryRow([0; 4]).0)),
        (4, store(&tables)),
        (5, store(&[0; 64])),
        (6, store(&[0; 64])),
        (7, store(&[0; 256])),
        (8, store(&[0; 8 + 128])),
    ];
    all.push((9, next.clone()));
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
    let Some(still) = takes(-1, 1.0) else {
        println!("no card here");
        return;
    };
    assert_eq!(still, COPIES);
    assert_eq!(takes(-1, -1.0), Some(COPIES), "the sun sees what stands still");
    assert_eq!(takes(0, 1.0), Some(COPIES), "the eye sees what moves");
    assert_eq!(takes(0, -1.0), Some(0), "the sun doesn't");
}
