//! What `cull` leaves out because ground or buildings hide it, checked on this machine's own card. Without one the
//! test says so and passes.

use bytemuck::Zeroable;
use gpu::rows::{FrameRow, InstanceRow, PlacedRow, PoolSizes};
use wgpu::util::DeviceExt as _;

const PAGE: usize = 4096;
/// Squares of 8 pixels along a side of the picture. The left half is covered 10 m away, the right half is open.
const SQUARES: u32 = 64;
const WHOLE: u32 = 65_535 << 16;

/// A flat cluster 20 m away, unless `depth` says otherwise. A metre of x is 1.6 squares there, and 0 is the middle.
struct Flat {
    /// Metres left of the middle where its points begin and end: whole numbers.
    from: u32,
    to: u32,
    depth: f32,
    /// Where one point in the middle of the list stands instead.
    stray: Option<u32>,
    /// Where that point's coarser form stands.
    coarse: Option<u32>,
    bits: u32,
    weight: u32,
}

const STILL: Flat = Flat {
    from: 10,
    to: 2,
    depth: 20.0,
    stray: None,
    coarse: None,
    bits: 0,
    weight: WHOLE,
};

/// Which of them `cull` keeps, and what it counts as hidden: clusters and triangles. `first`: the first pictures' own.
fn keeps(flats: &[Flat], on: bool, first: bool) -> Option<(Vec<bool>, [u32; 2])> {
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).ok()?;
    let steps = gpu::wgsl::cut_steps(&PoolSizes::LAPTOP);
    let (entry, code) = steps.into_iter().find(|s| s.0 == "cull").unwrap();
    let short = gpu::wgsl::first_steps(&PoolSizes::LAPTOP).into_iter().find(|s| s.1 == entry).unwrap().2;
    let code = if first { short } else { code };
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

    let near = 0.1;
    let mut frame = FrameRow {
        // x and y reach the edge of the picture at depth 1, and one looks along -z.
        view_proj: [
            [1., 0., 0., 0.],
            [0., 1., 0., 0.],
            [0., 0., 0., -1.],
            [0., 0., near, 0.],
        ],
        right: [1., 0., 0., 0.],
        up: [0., 1., 0., 0.],
        forward: [0., 0., -1., near],
        soft: [1., 0., 1., f32::from(u8::from(on))],
        // Zones' own shaders, and with them all that moves, end 100 m away.
        blend: [66., 100., 0., 0.],
        ..Zeroable::zeroed()
    };
    let side = SQUARES as f32 * 8.0;
    frame.screen = [side, side, 1.0 / side, 1.0 / side];

    let mut pages = vec![0u32; PAGE];
    let points = 16 + flats.len() * 16;
    pages[4] = (points as u32 * 4) << 16;
    let mut placed = Vec::new();
    for (i, flat) in flats.iter().enumerate() {
        let (at, first) = (16 + i * 16, i * 17);
        // Its ball reaches past its ends, over the strays too, and towards the eye.
        let middle = -((flat.from + flat.to) as f32) / 2.0;
        let radius = (flat.from - flat.to) as f32 / 2.0 + 4.0;
        let c = &mut pages[at..][..16];
        c[..4].copy_from_slice(&[middle, 0.0, -flat.depth, radius].map(f32::to_bits));
        c[4..7].copy_from_slice(&[-(flat.from as f32), 0.0, -flat.depth].map(f32::to_bits));
        c[10] = 127 << 24;
        c[11] = first as u32 | (i as u32) << 22;
        c[12] = 16 | 10 << 8;
        for k in 0..17 {
            let metres = match k {
                7 => flat.stray.unwrap_or(flat.to),
                16 => flat.coarse.unwrap_or(flat.to),
                _ => flat.from - (flat.from - flat.to) * (k as u32 % 16) / 15,
            };
            let to = if k == 7 { 16 } else { k };
            let p = &mut pages[points + (first + k) * 5..][..2];
            (p[0], p[1]) = (flat.from - metres, ((first + to) as u32) << 22);
        }
        placed.push(PlacedRow {
            cluster: at as u32,
            instance: 0,
            material: flat.weight,
            bits: flat.bits,
        });
    }
    let still = InstanceRow {
        transform: [1., 0., 0., 0., 0., 1., 0., 0., 0., 0., 1., 0.],
        ..Zeroable::zeroed()
    };

    let levels = 4;
    let cover = (0..levels).flat_map(|level| {
        let n = SQUARES >> level;
        (0..n * n).map(move |i| if i % n < n / 2 { near / 10.0 } else { 0.0f32 })
    });
    let cover = device.create_texture_with_data(
        &queue,
        &wgpu::TextureDescriptor {
            label: None,
            size: wgpu::Extent3d {
                width: SQUARES,
                height: SQUARES,
                depth_or_array_layers: 1,
            },
            mip_level_count: levels,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::R32Float,
            usage: wgpu::TextureUsages::TEXTURE_BINDING,
            view_formats: &[],
            texture_binding_view_dimension: None,
        },
        wgpu::util::TextureDataOrder::MipMajor,
        bytemuck::cast_slice(&cover.collect::<Vec<f32>>()),
    );
    let cover = cover.create_view(&Default::default());

    let buffer = |contents: &[u8], usage| {
        device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: None,
            contents,
            usage: usage | wgpu::BufferUsages::COPY_SRC,
        })
    };
    let store = |words: &[u32]| buffer(bytemuck::cast_slice(words), wgpu::BufferUsages::STORAGE);
    let frame = buffer(bytemuck::bytes_of(&frame), wgpu::BufferUsages::UNIFORM);
    let (seen, lists) = (
        store(&[0; 64 * 8]),
        store(&[0; gpu::rows::LIST_WORDS as usize]),
    );
    let own = [
        store(&pages),
        store(bytemuck::cast_slice(&placed)),
        store(&[0; 64]),
        store(bytemuck::cast_slice(&[still])),
        store(&[0; 16]),
        store(&[0, 0, 0, flats.len() as u32, 0, 0, 0, 0]),
    ];
    let own = [&frame].into_iter().chain(&own).chain([&seen, &lists]);
    let entries = [0, 1].into_iter().chain(3..).zip(own);
    let entries = entries.map(|(binding, b)| wgpu::BindGroupEntry {
        binding,
        resource: b.as_entire_binding(),
    });
    let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: None,
        layout: &pipeline.get_bind_group_layout(0),
        entries: &entries.collect::<Vec<_>>(),
    });
    let hidden = (!first).then(|| device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: None,
        layout: &pipeline.get_bind_group_layout(1),
        entries: &[wgpu::BindGroupEntry {
            binding: 0,
            resource: wgpu::BindingResource::TextureView(&cover),
        }],
    }));
    let back = device.create_buffer(&wgpu::BufferDescriptor {
        label: None,
        size: 4 * (260 + 64 * 8),
        usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    let mut encoder = device.create_command_encoder(&Default::default());
    {
        let mut pass = encoder.begin_compute_pass(&Default::default());
        pass.set_pipeline(&pipeline);
        pass.set_bind_group(0, &group, &[]);
        if let Some(hidden) = &hidden {
            pass.set_bind_group(1, hidden, &[]);
        }
        pass.dispatch_workgroups(1, 1, 1);
    }
    encoder.copy_buffer_to_buffer(&lists, 0, &back, 0, 4 * 260);
    encoder.copy_buffer_to_buffer(&seen, 0, &back, 4 * 260, 4 * 64 * 8);
    queue.submit([encoder.finish()]);
    back.slice(..)
        .map_async(wgpu::MapMode::Read, |r| r.expect("map"));
    device
        .poll(wgpu::PollType::wait_indefinitely())
        .expect("poll");
    let view = back.slice(..).get_mapped_range().expect("mapped");
    let words: Vec<u32> = bytemuck::pod_collect_to_vec(&view[..]);
    let mut kept = vec![false; flats.len()];
    let warm = 8; // the first rows are for hidden first draws
    for row in words[260..].chunks(8).skip(warm).take(words[256] as usize) {
        kept[(row[0] as usize - 16) / 16] = true;
    }
    Some((kept, [words[258], words[259]]))
}

#[test]
fn only_what_is_wholly_behind_is_left_out() {
    let flats = [
        // Far from the edge, so even its ball is behind. Then one whose ball reaches over the edge and whose points don't.
        Flat {
            from: 14,
            to: 10,
            ..STILL
        },
        STILL,
        // One point over the edge.
        Flat {
            stray: Some(0),
            from: 10,
            ..STILL
        },
        // Only where that point is going, or comes from. Without a slide that doesn't count.
        Flat {
            coarse: Some(0),
            weight: 30_000 << 16,
            ..STILL
        },
        Flat {
            coarse: Some(0),
            ..STILL
        },
        Flat {
            weight: 30_000 << 16,
            ..STILL
        },
        // Nearer than what would hide it, and just behind it.
        Flat {
            from: 4,
            to: 1,
            depth: 9.0,
            ..STILL
        },
        Flat {
            from: 4,
            to: 1,
            depth: 10.1,
            ..STILL
        },
        // Its shader may move it by 2 m. That takes the first over the edge, and the second not.
        Flat { bits: 8, ..STILL },
        Flat {
            from: 12,
            to: 4,
            bits: 8,
            ..STILL
        },
        // So far away nothing moves.
        Flat {
            from: 40,
            to: 1,
            depth: 150.0,
            bits: 8,
            ..STILL
        },
    ];
    let shows = [
        false, false, true, true, false, false, true, false, true, false, false,
    ];
    let Some((kept, hidden)) = keeps(&flats, true, false) else {
        return eprintln!("no graphics card, so nothing was tested");
    };
    assert_eq!(kept, shows);
    let gone = shows.iter().filter(|s| !**s).count() as u32;
    assert_eq!(hidden, [gone, gone * 10]);
    // The first pictures' own leaves nothing out, whatever the frame says.
    for (on, first) in [(false, false), (false, true), (true, true)] {
        let (kept, hidden) = keeps(&flats, on, first).expect("a card");
        assert!(kept.iter().all(|k| *k), "turned off, all stay: {kept:?}");
        assert_eq!(hidden, [0, 0]);
    }
}
