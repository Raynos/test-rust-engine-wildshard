//! The poses of a kind's movers reach every one of its zones, each in its own cell, and nobody else's rows.
//! On this machine's own card; without one the test says so and passes.

use bytemuck::Zeroable;
use gpu::rows::{AWAY, CARRY, Carry, InstanceRow, PoolSizes};
use wgpu::util::DeviceExt as _;

/// The instances after `carry` has put these poses there. Before, all are empty.
fn carried(poses: &[[f32; 12]], carries: &[Carry], many: usize) -> Option<Vec<InstanceRow>> {
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).ok()?;
    let steps = gpu::wgsl::cut_steps(&PoolSizes::LAPTOP);
    let (entry, code) = steps.iter().find(|s| s.0 == "carry").unwrap();
    let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: None,
        source: wgpu::ShaderSource::Wgsl(code.clone().into()),
    });
    let pipeline = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
        label: None,
        layout: None,
        module: &module,
        entry_point: Some(entry),
        compilation_options: Default::default(),
        cache: None,
    });
    let store = |bytes: &[u8]| {
        device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: None,
            contents: bytes,
            usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC,
        })
    };
    let rows = store(bytemuck::cast_slice(&vec![InstanceRow::zeroed(); many]));
    let (poses, all) = (
        store(bytemuck::cast_slice(poses)),
        store(bytemuck::cast_slice(carries)),
    );
    let entries: Vec<_> = (3..)
        .zip([&poses, &all, &rows])
        .map(|(binding, b)| wgpu::BindGroupEntry {
            binding,
            resource: b.as_entire_binding(),
        })
        .collect();
    let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: None,
        layout: &pipeline.get_bind_group_layout(0),
        entries: &entries,
    });
    let back = device.create_buffer(&wgpu::BufferDescriptor {
        label: None,
        size: rows.size(),
        usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    let mut encoder = device.create_command_encoder(&Default::default());
    {
        let mut pass = encoder.begin_compute_pass(&Default::default());
        pass.set_pipeline(&pipeline);
        pass.set_bind_group(0, &group, &[]);
        pass.dispatch_workgroups(carries.len() as u32, 1, 1);
    }
    encoder.copy_buffer_to_buffer(&rows, 0, &back, 0, rows.size());
    queue.submit([encoder.finish()]);
    back.slice(..)
        .map_async(wgpu::MapMode::Read, |r| r.expect("map"));
    device
        .poll(wgpu::PollType::wait_indefinitely())
        .expect("poll");
    Some(bytemuck::pod_collect_to_vec(
        &back.slice(..).get_mapped_range().expect("mapped")[..],
    ))
}

#[test]
fn every_zone_of_a_kind_gets_all_its_movers() {
    let poses: Vec<[f32; 12]> = (0..137)
        .map(|n| std::array::from_fn(|k| (n * 12 + k) as f32))
        .collect();
    // One kind has 130 movers and the other 7. The first has two zones. Between them is somebody else's row.
    let zones = [
        (0u32, 130u32, 5u32, [-3, 2], 40u32),
        (130, 7, 136, [4, -1], 9),
        (0, 130, 144, [0, 7], 40),
    ];
    let mut carries = Vec::new();
    for (first, many, to, cell, space) in zones {
        carries.extend((0..many.div_ceil(CARRY)).map(|b| Carry {
            first: first + b * CARRY,
            count: (many - b * CARRY).min(CARRY),
            to: to + b * CARRY,
            space: InstanceRow::space(space, [255; 2]),
            cell: InstanceRow::cell(cell),
            away: [0; 2],
        }));
    }
    // The second block of the first zone lacks two, and the other zone of that kind has them.
    carries[1].away = [1 << 3, 1 << 31];
    let Some(rows) = carried(&poses, &carries, 300) else {
        return eprintln!("no graphics card, so nothing was tested");
    };
    let mut wanted = vec![InstanceRow::zeroed(); 300];
    for (first, many, to, cell, space) in zones {
        for n in 0..many {
            wanted[(to + n) as usize] = InstanceRow {
                transform: poses[(first + n) as usize],
                tint: [1.0; 4],
                cell: InstanceRow::cell(cell),
                space: InstanceRow::space(space, [255; 2]),
                seed: 0.5,
            };
        }
    }
    for gone in [64 + 3, 64 + 63] {
        wanted[5 + gone].transform[7] -= AWAY;
    }
    assert!(rows == wanted);
}
