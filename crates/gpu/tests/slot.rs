//! `ws_slot` of `shade.wgsl`: which picture lies in a slot of a material that is only known while drawing. Run on this
//! machine's own card; without one the test says so and passes.

use wgpu::util::DeviceExt as _;

const SHADE: &str = include_str!("../src/wgsl/shade.wgsl");

#[test]
fn every_slot_gives_its_picture() {
    let instance = wgpu::Instance::default();
    let Ok(adapter) = pollster::block_on(instance.request_adapter(&Default::default())) else {
        println!("no graphics card here: nothing tested");
        return;
    };
    let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).unwrap();
    let at = SHADE.find("fn ws_slot(").unwrap();
    let function = &SHADE[at..at + SHADE[at..].find("\n}").unwrap() + 2];
    let code = [
        "struct MaterialRow { p: array<vec4f, 8>, tex: array<u32, 16> }
@group(0) @binding(0) var<storage, read> rows: array<MaterialRow>;
@group(0) @binding(1) var<storage, read> asks: array<u32>;
@group(0) @binding(2) var<storage, read_write> out: array<u32>;",
        function,
        "@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  out[id.x] = ws_slot(rows[id.x % 2u], asks[id.x]);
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
    // Two rows of 48 words, with the pictures after 32 numbers. No two pictures are the same, and one slot is empty.
    let picture = |row: u32, slot: u32| {
        if slot == 7 {
            u32::MAX
        } else {
            1000 * row + slot * 3 + 1
        }
    };
    let rows: Vec<u32> = (0..2)
        .flat_map(|row| {
            (0..48).map(move |i| {
                if i < 32 {
                    9_000_000 + i
                } else {
                    picture(row, i - 32)
                }
            })
        })
        .collect();
    // Past the last slot it is the last: a shader's own number may be anything.
    let asks: Vec<u32> = [
        0,
        1,
        2,
        3,
        4,
        5,
        6,
        7,
        8,
        9,
        10,
        11,
        12,
        13,
        14,
        15,
        16,
        17,
        4_000,
        u32::MAX,
    ]
    .into_iter()
    .flat_map(|slot| [slot, slot])
    .collect();
    let size = asks.len() as u64 * 4;
    let buffer = |contents: &[u32]| {
        device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: None,
            contents: bytemuck::cast_slice(contents),
            usage: wgpu::BufferUsages::STORAGE,
        })
    };
    let made = |usage| {
        device.create_buffer(&wgpu::BufferDescriptor {
            label: None,
            size,
            usage,
            mapped_at_creation: false,
        })
    };
    let out = made(wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC);
    let back = made(wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST);
    let (rows, given) = (buffer(&rows), buffer(&asks));
    let entries = [&rows, &given, &out].map(|b| b.as_entire_binding());
    let entries: Vec<_> = (0..)
        .zip(entries)
        .map(|(binding, resource)| wgpu::BindGroupEntry { binding, resource })
        .collect();
    let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: None,
        layout: &pipeline.get_bind_group_layout(0),
        entries: &entries,
    });
    let mut encoder = device.create_command_encoder(&Default::default());
    {
        let mut pass = encoder.begin_compute_pass(&Default::default());
        pass.set_pipeline(&pipeline);
        pass.set_bind_group(0, &group, &[]);
        pass.dispatch_workgroups(asks.len() as u32, 1, 1);
    }
    encoder.copy_buffer_to_buffer(&out, 0, &back, 0, size);
    queue.submit([encoder.finish()]);
    back.slice(..)
        .map_async(wgpu::MapMode::Read, |r| r.unwrap());
    device.poll(wgpu::PollType::wait_indefinitely()).unwrap();
    let bytes = back.slice(..).get_mapped_range().unwrap();
    let said: Vec<u32> = bytemuck::cast_slice(&bytes).to_vec();
    let want: Vec<u32> = (0..)
        .zip(&asks)
        .map(|(i, &slot)| picture(i % 2, slot.min(15)))
        .collect();
    assert_eq!(said, want);
}

/// A row asked by a number that is only known while drawing costs every pixel a copy of it: docs/memory.md.
#[test]
fn no_text_of_ours_asks_the_row_itself() {
    let folder = concat!(env!("CARGO_MANIFEST_DIR"), "/src/wgsl");
    for file in std::fs::read_dir(folder).unwrap() {
        let path = file.unwrap().path();
        let text = std::fs::read_to_string(&path).unwrap();
        for (i, line) in text.lines().enumerate() {
            let line = line.split("//").next().unwrap();
            let fixed = |s: &str| s.starts_with(|c: char| c.is_ascii_digit());
            assert!(
                line.split(".tex[").skip(1).all(fixed),
                "{} {}: ask `ws_slot`",
                path.display(),
                i + 1
            );
        }
    }
}
