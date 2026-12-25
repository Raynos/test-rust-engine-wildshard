//! Which pieces of trees hide others, checked on this machine's own card. Without one the tests say so and pass.

use bytemuck::Zeroable;
use gpu::rows::{CellRow, FrameRow, InstanceRow, PoolSizes, TREES};
use wgpu::util::DeviceExt as _;

/// From cells.wgsl.
const CELLS_AT: usize = 12_296;
/// Metres from which on nothing moves.
const STILL: f32 = 30.0;
const BAKED: u32 = 0xffff;
/// The zone's second material moves.
const MOVES: u32 = 1;

/// Runs one entry of `code` over these buffers, and gives back the last of them.
fn run(code: &str, entry: &str, buffers: &[(u32, &[u8])], items: u32) -> Option<Vec<u32>> {
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).ok()?;
    let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: None,
        source: wgpu::ShaderSource::Wgsl(code.into()),
    });
    let pipeline = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
        label: None,
        layout: None,
        module: &module,
        entry_point: Some(entry),
        compilation_options: Default::default(),
        cache: None,
    });
    let made = buffers.iter().map(|&(binding, contents)| {
        let kind = if binding == 0 {
            wgpu::BufferUsages::UNIFORM
        } else {
            wgpu::BufferUsages::STORAGE
        };
        let usage = kind | wgpu::BufferUsages::COPY_SRC;
        let b = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: None,
            contents,
            usage,
        });
        (binding, b)
    });
    let made: Vec<_> = made.collect();
    let entries = made.iter().map(|(binding, b)| wgpu::BindGroupEntry {
        binding: *binding,
        resource: b.as_entire_binding(),
    });
    let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: None,
        layout: &pipeline.get_bind_group_layout(0),
        entries: &entries.collect::<Vec<_>>(),
    });
    let last = &made.last()?.1;
    let back = device.create_buffer(&wgpu::BufferDescriptor {
        label: None,
        size: last.size(),
        usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    let mut encoder = device.create_command_encoder(&Default::default());
    {
        let mut pass = encoder.begin_compute_pass(&Default::default());
        pass.set_pipeline(&pipeline);
        pass.set_bind_group(0, &group, &[]);
        pass.dispatch_workgroups(items, 1, 1);
    }
    encoder.copy_buffer_to_buffer(last, 0, &back, 0, last.size());
    queue.submit([encoder.finish()]);
    back.slice(..)
        .map_async(wgpu::MapMode::Read, |r| r.expect("map"));
    device
        .poll(wgpu::PollType::wait_indefinitely())
        .expect("poll");
    let view = back.slice(..).get_mapped_range().expect("mapped");
    Some(bytemuck::pod_collect_to_vec(&view[..]))
}

/// One piece straight ahead: metres away, its radius, its flags and its material.
type Piece = (f32, f32, u32, u32);

fn hides(pieces: &[Piece], hiding: bool) -> Option<Vec<u32>> {
    let steps = gpu::wgsl::cut_steps(&PoolSizes::LAPTOP);
    let choose = &steps.iter().find(|s| s.0 == "choose").unwrap().1;
    let ask = "
@group(0) @binding(10) var<storage, read_write> ws_says: array<u32>;
@compute @workgroup_size(1) fn ask(@builtin(global_invocation_id) id: vec3u) {
  let c = id.x * 16u;
  ws_says[id.x] = u32(ws_hides(c, ws_pages[c + 15u], ws_instances[0], ws_cell_row(0u), 1.0));
}";
    let mut pages = vec![0u32; pieces.len() * 16];
    for (page, &(far, radius, flags, material)) in pages.chunks_mut(16).zip(pieces) {
        page[2] = (-far).to_bits();
        page[3] = radius.to_bits();
        page[12] = material << 16 | 1 << 8;
        page[15] = flags;
    }
    let cell = CellRow::zeroed(); // its materials start at 0
    let mut tables = vec![0u32; CELLS_AT + 16];
    tables[8 + MOVES as usize] = 8;
    tables[CELLS_AT..].copy_from_slice(bytemuck::cast_slice(bytemuck::bytes_of(&cell)));
    let mut frame = FrameRow::zeroed();
    frame.planes = [[0.0, 0.0, -1.0, 0.0]; 5];
    frame.forward = [0.0, 0.0, -1.0, 0.1];
    frame.up = [0.0, 0.5, 0.0, 0.0];
    frame.blend[1] = STILL;
    frame.soft = [1.0, 0.0, 1.0, f32::from(hiding)];
    let there = InstanceRow {
        transform: [1., 0., 0., 0., 0., 1., 0., 0., 0., 0., 1., 0.],
        ..Zeroable::zeroed()
    };
    let says = vec![7u32; pieces.len()];
    let buffers: [(u32, &[u8]); 5] = [
        (0, bytemuck::bytes_of(&frame)),
        (1, bytemuck::cast_slice(&pages)),
        (4, bytemuck::cast_slice(&tables)),
        (7, bytemuck::bytes_of(&there)),
        (10, bytemuck::cast_slice(&says)),
    ];
    run(
        &format!("{choose}{ask}"),
        "ask",
        &buffers,
        pieces.len() as u32,
    )
}

#[test]
fn only_what_is_solid_large_and_still_hides() {
    let cases: [(&str, Piece, u32); 13] = [
        ("a trunk", (10.0, 1.0, 0, 0), 1),
        ("in the engine's own look", (10.0, 1.0, 0, BAKED), 1),
        ("with two sides", (10.0, 1.0, 1, 0), 0),
        ("cut out", (10.0, 1.0, 8, 0), 0),
        ("blended", (10.0, 1.0, 16, 0), 0),
        ("added", (10.0, 1.0, 32, 0), 0),
        ("loose leaves", (10.0, 1.0, 128, 0), 0),
        ("small on the screen", (10.0, 0.09, 0, 0), 0),
        ("just large enough", (10.0, 0.11, 0, 0), 1),
        ("behind the eye", (-10.0, 1.0, 0, 0), 0),
        ("moved by the wind", (10.0, 1.0, 0, MOVES), 0),
        ("where some of it still moves", (30.5, 1.0, 0, MOVES), 0),
        ("where nothing moves any more", (31.5, 1.0, 0, MOVES), 1),
    ];
    let pieces = cases.map(|c| c.1);
    let Some(says) = hides(&pieces, true) else {
        return eprintln!("no graphics card, so nothing was tested");
    };
    for ((what, _, want), says) in cases.iter().zip(&says) {
        assert_eq!(says, want, "{what}");
    }
    let off = hides(&pieces, false).expect("the card is still there");
    assert!(off.iter().all(|&s| s == 0), "hiding is switched off: {off:?}");
}

#[test]
fn if_there_is_no_room_for_all_none_hides() {
    for (wanted, drawn) in [(0, 0), (5, 5), (TREES, TREES), (TREES + 1, 0)] {
        let mut steps = [0u32; 137];
        steps[136] = wanted;
        let buffers: [(u32, &[u8]); 2] = [
            (3, bytemuck::cast_slice(&steps)),
            (4, bytemuck::cast_slice(&[9u32; 5])),
        ];
        let Some(draw) = run(&gpu::wgsl::cover_trees(), "cover_trees", &buffers, 1) else {
            return;
        };
        assert_eq!(draw, [288, drawn, 0, 0, wanted]);
    }
}
