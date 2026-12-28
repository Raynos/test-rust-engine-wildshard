//! The shader's rule for where plants stand is the cook's, checked on this machine's own
//! graphics card. Without one the test says so and passes.

use bytemuck::Zeroable as _;
use format::field::{FieldRow, MAX_PLANTS, Sample};
use gpu::rows::{
    CellRow, FIELD_BLOCK, FIELD_BLOCK_WORDS, FIELD_BLOCKS_AT, FIELD_MAPS, FIELD_ROW_WORDS,
    FIELD_ROWS, FrameRow, InstanceRow, PoolSizes,
};
use wgpu::util::DeviceExt as _;

const PLANTS: usize = 8_192;

/// Runs `wgsl/plant.wgsl` for each `[start, i, n, shapes]`, and `ws_thin` for `[distance, reach,
/// more, rank]`.
fn on_the_card(asks: &[[u32; 4]], thin: &[[f32; 4]]) -> Option<Vec<[u32; 12]>> {
    let instance = wgpu::Instance::default();
    let adapter =
        pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions::default()));
    let (device, queue) = pollster::block_on(
        adapter
            .ok()?
            .request_device(&wgpu::DeviceDescriptor::default()),
    )
    .ok()?;
    let code = format!(
        "{}
        struct Out {{ at: vec2u, chance: f32, turn: f32, tall: f32, shape: u32, rank: f32, start: u32,
                      keep: f32, wide: f32, grown: f32, spare: u32 }}
        @group(0) @binding(0) var<storage, read> asks: array<vec4u>;
        @group(0) @binding(1) var<storage, read> thin: array<vec4f>;
        @group(0) @binding(2) var<storage, read_write> out: array<Out>;
        @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {{
          let a = asks[id.x];
          let start = ws_tile_start(a.x, bitcast<vec2i>(a.zw));
          let p = ws_plant(start, a.y & 0xffffu, a.y >> 16u, 1u + a.y % 4u);
          let d = thin[id.x];
          let t = ws_thin(d.x, d.y, d.z, p.rank);
          out[id.x] = Out(p.at, p.chance, p.turn, p.tall, p.shape, p.rank, start, t.x, t.y,
                          ws_grown(t.x, d.w), 0u);
        }}",
        gpu::wgsl::plant_rule()
    );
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
    let input = |bytes: &[u8]| {
        device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: None,
            contents: bytes,
            usage: wgpu::BufferUsages::STORAGE,
        })
    };
    let size = asks.len() as u64 * 48;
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
    let buffers = [
        input(bytemuck::cast_slice(asks)),
        input(bytemuck::cast_slice(thin)),
        out.clone(),
    ];
    let entries: Vec<_> = buffers
        .iter()
        .enumerate()
        .map(|(i, b)| wgpu::BindGroupEntry {
            binding: i as u32,
            resource: b.as_entire_binding(),
        })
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
        pass.dispatch_workgroups(asks.len().div_ceil(64) as u32, 1, 1);
    }
    encoder.copy_buffer_to_buffer(&out, 0, &back, 0, size);
    queue.submit([encoder.finish()]);
    back.slice(..)
        .map_async(wgpu::MapMode::Read, |r| r.expect("map"));
    device
        .poll(wgpu::PollType::wait_indefinitely())
        .expect("poll");
    let view = back.slice(..).get_mapped_range().expect("mapped");
    Some(bytemuck::pod_collect_to_vec(&view[..]))
}

#[test]
fn the_shader_and_the_cook_agree_on_every_plant() {
    let field = |k: usize| FieldRow {
        seed: 0x9e37_79b9u32.wrapping_mul(k as u32 / 97),
        shapes: 1,
        reach: 40.0 + (k % 7) as f32 * 30.0,
        ..Default::default()
    };
    let (mut asks, mut thin, mut expected) = (Vec::new(), Vec::new(), Vec::new());
    for k in 0..PLANTS {
        let f = field(k);
        // Every size of tile from one plant to the most there may be.
        let n = [1, 2, 3, 64, 100, 2_880, 9_999, MAX_PLANTS][k % 8];
        let i = (k as u32 * 37) % n;
        let tile = [k as i32 % 23 - 11, -(k as i32 % 31)];
        let packed = i | n << 16;
        let start = f.start(tile);
        let p = FieldRow {
            shapes: 1 + packed % 4,
            ..f
        }
        .plant(start, i, n);
        let (d, more) = (k as f32 * 0.03, [0.5, 1.0, 6.0][k % 3]);
        let t = f.thin_more(d, more);
        asks.push([f.seed, packed, tile[0] as u32, tile[1] as u32]);
        thin.push([d, f.reach, more, p.rank]);
        expected.push((start, p, t, t.grown(p.rank)));
    }
    let Some(out) = on_the_card(&asks, &thin) else {
        eprintln!("no graphics card, so nothing was compared");
        return;
    };
    for (k, (o, (start, p, t, grown))) in out.iter().zip(expected).enumerate() {
        let f = |i: usize| f32::from_bits(o[i]);
        // Whole numbers, and what comes straight from them: to the bit.
        assert_eq!(
            (o[7], [o[0], o[1]], o[5]),
            (start, p.at, p.shape),
            "plant {k}"
        );
        assert_eq!((f(2), f(3), f(4)), (p.chance, p.turn, p.tall), "plant {k}");
        // Division may be a hair off on a graphics card.
        for (what, a, b) in [
            ("rank", f(6), p.rank),
            ("keep", f(8), t.keep),
            ("wide", f(9), p.width()),
            ("grown", f(10), grown),
        ] {
            assert!((a - b).abs() < 1e-4, "{what} of plant {k}: {a} and {b}");
        }
    }
}

/// From cells.wgsl.
const CELLS_AT: usize = 12_296;
/// One plant for each of the 64 threads that look at a tile of 8 m.
const TILE_PLANTS: usize = 64;

/// The step `grow` for one tile of a field that is full of plants and flat at height 0, seen from `eye`: the rows of all of them.
fn grown(field: &FieldRow, first_space: u32, eye: [f32; 3]) -> Option<Vec<InstanceRow>> {
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).ok()?;
    let steps = gpu::wgsl::cut_steps(&PoolSizes::LAPTOP);
    let (entry, code) = steps.iter().find(|s| s.0 == "grow").unwrap();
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

    // The row, one shape of one cluster, and a map of one block.
    let mut fields = vec![0u32; (FIELD_MAPS + FIELD_BLOCK_WORDS) as usize];
    let row = FieldRow { map: FIELD_BLOCKS_AT, ..*field };
    fields[..FIELD_ROW_WORDS as usize].copy_from_slice(bytemuck::cast_slice(bytemuck::bytes_of(&row)));
    let shape = [16, 1, 0, 1f32.to_bits()];
    fields[(FIELD_ROWS * FIELD_ROW_WORDS) as usize..][..4].copy_from_slice(&shape);
    fields[FIELD_BLOCKS_AT as usize] = FIELD_MAPS;
    let full = Sample { density: 255, tint: [255; 3], light: 0xff, ..Default::default() };
    let map = [full; (FIELD_BLOCK[0] * FIELD_BLOCK[1]) as usize];
    fields[FIELD_MAPS as usize..].copy_from_slice(bytemuck::cast_slice(&map));

    let cell = CellRow { spaces: first_space, ..CellRow::zeroed() };
    let mut tables = vec![0u32; CELLS_AT + 16];
    tables[CELLS_AT..].copy_from_slice(bytemuck::cast_slice(bytemuck::bytes_of(&cell)));
    let mut frame = FrameRow::zeroed();
    frame.cut = [1.0, 1.0, 1.0, 0.0];
    frame.cam_pos[..3].copy_from_slice(&eye);

    let buffer = |contents: &[u8], usage| {
        device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: None,
            contents,
            usage: usage | wgpu::BufferUsages::COPY_SRC,
        })
    };
    let store = |words: &[u32]| buffer(bytemuck::cast_slice(words), wgpu::BufferUsages::STORAGE);
    let none = [InstanceRow::zeroed(); TILE_PLANTS];
    let instances = store(bytemuck::cast_slice(&none));
    let buffers = [
        (0, buffer(bytemuck::bytes_of(&frame), wgpu::BufferUsages::UNIFORM)),
        (3, store(&[0; 4])),
        (4, store(&tables)),
        (5, store(&fields)),
        (6, store(&[0; TILE_PLANTS * 4])),
        (7, instances.clone()),
        (8, store(&[0; 136])),
        (9, store(&[0; 136])),
    ];
    let entries = buffers.iter().map(|(binding, b)| wgpu::BindGroupEntry {
        binding: *binding,
        resource: b.as_entire_binding(),
    });
    let own = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: None,
        layout: &pipeline.get_bind_group_layout(0),
        entries: &entries.collect::<Vec<_>>(),
    });
    // The picture of what hides things. This frame doesn't ask it.
    let cover = device.create_texture(&wgpu::TextureDescriptor {
        label: None,
        size: wgpu::Extent3d { width: 8, height: 8, depth_or_array_layers: 1 },
        mip_level_count: 4,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: wgpu::TextureFormat::Rgba8Unorm,
        usage: wgpu::TextureUsages::TEXTURE_BINDING,
        view_formats: &[],
        texture_binding_view_dimension: None,
    });
    let hidden = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: None,
        layout: &pipeline.get_bind_group_layout(1),
        entries: &[wgpu::BindGroupEntry {
            binding: 0,
            resource: wgpu::BindingResource::TextureView(&cover.create_view(&Default::default())),
        }],
    });
    let back = device.create_buffer(&wgpu::BufferDescriptor {
        label: None,
        size: size_of_val(&none) as u64,
        usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    let mut encoder = device.create_command_encoder(&Default::default());
    {
        let mut pass = encoder.begin_compute_pass(&Default::default());
        pass.set_pipeline(&pipeline);
        pass.set_bind_group(0, &own, &[]);
        pass.set_bind_group(1, &hidden, &[]);
        pass.dispatch_workgroups(1, 1, 1);
    }
    encoder.copy_buffer_to_buffer(&instances, 0, &back, 0, size_of_val(&none) as u64);
    queue.submit([encoder.finish()]);
    back.slice(..).map_async(wgpu::MapMode::Read, |r| r.expect("map"));
    device.poll(wgpu::PollType::wait_indefinitely()).expect("poll");
    let view = back.slice(..).get_mapped_range().expect("mapped");
    Some(bytemuck::pod_collect_to_vec(&view[..]))
}

/// A cluster names its space, counted from its zone's first, and the drawing adds that to the space of the copy. So a
/// plant's copy has to name the zone's first space, whichever one its field is in. When it named the field's own, that
/// counted twice, and the plants took the light of a space of some other zone.
#[test]
fn a_plant_names_its_zones_first_space_and_its_clusters_the_rest() {
    const FIRST: u32 = 5;
    let field = |space| FieldRow {
        space,
        shapes: 1,
        steps: 1,
        seed: 7,
        step: 8.0,
        reach: 200.0,
        w: 3,
        h: 3,
        per_m2: 1.0,
        size: [1.0; 2],
        ..Default::default()
    };
    for space in [0, 1, 3] {
        let Some(plants) = grown(&field(space), FIRST, [0.0, 1.7, 0.0]) else {
            return eprintln!("no graphics card, so nothing was tested");
        };
        for (i, p) in plants.iter().enumerate() {
            assert!(p.transform[5] > 0.0, "plant {i} of a field in space {space} isn't there");
            assert_eq!(p.space, InstanceRow::space(FIRST, [255; 2]) | InstanceRow::GROWN, "plant {i} of a field in space {space}");
        }
    }
}

/// Somebody who walks through high grass had single blades across half the picture. So near the eye they end below it,
/// whatever their size, and a few metres off they have their whole height again.
#[test]
fn no_plant_stands_in_the_eyes_way() {
    let field = FieldRow {
        shapes: 1,
        steps: 1,
        seed: 7,
        step: 8.0,
        reach: 200.0,
        w: 3,
        h: 3,
        per_m2: 1.0,
        size: [2.0; 2],
        ..Default::default()
    };
    let eye = [4.0, 1.7, 4.0];
    let Some(plants) = grown(&field, 0, eye) else {
        return eprintln!("no graphics card, so nothing was tested");
    };
    let (mut lower, mut whole) = (0, 0);
    for (i, p) in plants.iter().enumerate() {
        // The rows hold the axes one below the other, and the place in the fourth column.
        let (tall, x, z) = (p.transform[5], p.transform[3], p.transform[11]);
        if tall == 0.0 {
            continue;
        }
        let off = (x - eye[0]).hypot(z - eye[2]);
        let most = eye[1] - 0.5 + (off - 0.5).max(0.0) * 1.5;
        assert!(tall <= most + 1e-3, "plant {i}, {off} m from the eye, is {tall} m high, and {most} m are allowed");
        if off > 2.0 {
            assert!(tall > 1.99, "plant {i}, {off} m from the eye, has only {tall} m of its 2");
            whole += 1;
        } else if tall < 1.99 {
            lower += 1;
        }
    }
    assert!(lower > 0 && whole > 20, "{lower} lower and {whole} whole plants: the field doesn't lie round the eye");
}
