//! Blended clusters are drawn from far to near, however the card happened to list them.
//! On this machine's own card; without one the test says so and passes.

use gpu::rows::{LIST_WORDS, PoolSizes, SHEETS, SHEETS_IN_ORDER};
use wgpu::util::DeviceExt as _;

/// Words of `Lists` before the sheets, and where the counts stand in it.
const SHEETS_AT: usize = 262 + 64;
const COUNT_AT: usize = 260;
const RINGS_AT: usize = 262;

/// How far, the number, the draw list, triangles.
type Sheet = (f32, u32, u32, u32);

fn ring(far: f32) -> usize {
    ((far.sqrt() * 1.6) as usize).min(63)
}

/// Runs `share` and `sheets` on these, and gives for each where its indices start.
fn starts(sheets: &[Sheet]) -> Option<Vec<u32>> {
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).ok()?;
    let mut words = vec![0u32; LIST_WORDS as usize];
    words[COUNT_AT] = sheets.len() as u32;
    for (i, &(far, name, list, triangles)) in sheets.iter().enumerate() {
        words[list as usize] += triangles * 3;
        words[RINGS_AT + ring(far)] += 1;
        words[SHEETS_AT + i * 4..][..4].copy_from_slice(&[
            far.to_bits(),
            name,
            list | triangles << 16,
            u32::MAX,
        ]);
    }
    let store = |words: &[u32]| {
        device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: None,
            contents: bytemuck::cast_slice(words),
            usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC,
        })
    };
    let lists = store(&words);
    let args = store(&vec![0; 256 * 5]);
    let [fill, clusters, spots, chores] = [137, 8, 8, 8].map(|n| store(&vec![0; n]));
    let back = device.create_buffer(&wgpu::BufferDescriptor {
        label: None,
        size: lists.size(),
        usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    let steps = gpu::wgsl::cut_steps(&PoolSizes::LAPTOP);
    let mut encoder = device.create_command_encoder(&Default::default());
    let share: Vec<(u32, &wgpu::Buffer)> = vec![
        (3, &lists),
        (4, &args),
        (5, &fill),
        (6, &clusters),
        (7, &spots),
        (8, &chores),
    ];
    for (name, buffers, groups) in [
        ("share", share, 1),
        ("sheets", vec![(3, &lists), (4, &args)], SHEETS / 64),
    ] {
        let (entry, code) = steps.iter().find(|s| s.0 == name).unwrap();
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
        let entries: Vec<_> = buffers
            .iter()
            .map(|(binding, b)| wgpu::BindGroupEntry {
                binding: *binding,
                resource: b.as_entire_binding(),
            })
            .collect();
        let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: None,
            layout: &pipeline.get_bind_group_layout(0),
            entries: &entries,
        });
        let mut pass = encoder.begin_compute_pass(&Default::default());
        pass.set_pipeline(&pipeline);
        pass.set_bind_group(0, &group, &[]);
        pass.dispatch_workgroups(groups, 1, 1);
    }
    encoder.copy_buffer_to_buffer(&lists, 0, &back, 0, lists.size());
    queue.submit([encoder.finish()]);
    back.slice(..)
        .map_async(wgpu::MapMode::Read, |r| r.expect("map"));
    device
        .poll(wgpu::PollType::wait_indefinitely())
        .expect("poll");
    let words: Vec<u32> =
        bytemuck::pod_collect_to_vec(&back.slice(..).get_mapped_range().expect("mapped")[..]);
    Some(
        (0..sheets.len())
            .map(|i| words[SHEETS_AT + i * 4 + 3])
            .collect(),
    )
}

/// The same in another order.
fn mixed(sheets: &[Sheet]) -> Vec<Sheet> {
    let mut all: Vec<_> = sheets.to_vec();
    all.sort_by_key(|s| s.1.wrapping_mul(0x9e37_79b1) ^ s.0.to_bits());
    all
}

#[test]
fn the_nearest_comes_last_in_its_list() {
    // Two lists; some lie equally far, and two are alike in all things.
    let mut sheets: Vec<Sheet> = (0..600)
        .map(|n| ((n / 3) as f32 * 2.5, n, 7 + n % 2, 1 + n % 96))
        .collect();
    sheets.push(sheets[40]);
    let other = mixed(&sheets);
    let Some(first) = starts(&sheets) else {
        return eprintln!("no graphics card, so nothing was tested");
    };
    let second = starts(&other).unwrap();
    let by_place = |sheets: &[Sheet], starts: &[u32]| {
        let mut all: Vec<_> = starts.iter().copied().zip(sheets.iter().copied()).collect();
        all.sort_by_key(|x| x.0);
        all
    };
    let all = by_place(&sheets, &first);
    assert_eq!(
        all,
        by_place(&other, &second),
        "the order they came in shows"
    );
    let mut next = 0;
    for pair in all.windows(2) {
        let (a, b) = (pair[0].1, pair[1].1);
        assert!(a.2 < b.2 || a.2 == b.2 && a.0 >= b.0, "{a:?} before {b:?}");
    }
    for (start, sheet) in all {
        assert_eq!(start, next, "no gap and no overlap");
        next += sheet.3 * 3;
    }
}

#[test]
fn of_too_many_the_nearest_get_a_place() {
    let sheets: Vec<Sheet> = (0..SHEETS_IN_ORDER + 900)
        .map(|n| (n as f32 * 0.5, n, 9, 2))
        .collect();
    let other = mixed(&sheets);
    let Some(first) = starts(&sheets) else {
        return eprintln!("no graphics card, so nothing was tested");
    };
    let second = starts(&other).unwrap();
    let placed = |sheets: &[Sheet], starts: &[u32]| {
        let all = sheets.iter().zip(starts).filter(|x| *x.1 != u32::MAX);
        let mut all: Vec<_> = all.map(|(s, &at)| (s.1, at)).collect();
        all.sort();
        all
    };
    let all = placed(&sheets, &first);
    assert_eq!(all, placed(&other, &second));
    // Whole rings of them, so a few less than there is room for, and none further than one left out.
    assert!(all.len() as u32 <= SHEETS_IN_ORDER && all.len() as u32 > SHEETS_IN_ORDER * 9 / 10);
    assert!(all.iter().zip(0..).all(|(a, n)| a.0 == n));
}
