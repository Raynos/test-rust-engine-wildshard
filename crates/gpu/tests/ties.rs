//! Where two sheets lie in the same place, the same one always wins: wherever their pages lie on the card,
//! and in all their detail. On this machine's own card; without one the test says so and passes.

use bytemuck::Zeroable;
use gpu::rows::{
    CellRow, FrameRow, InstanceRow, LIST_WORDS, LampRow, PlacedRow, PoolSizes, SeenRow,
};
use std::collections::BTreeMap;
use wgpu::util::DeviceExt as _;

const PAGE: usize = 4096;
/// The first rows are for hidden draws.
const WARM: usize = 8;

/// The number of each cluster in `ws_pages`, by its place there and its instance.
fn ties(pages: &[u32], seeds: &[f32], placed: &[(u32, u32)]) -> Option<BTreeMap<(u32, u32), u32>> {
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).ok()?;
    let steps = gpu::wgsl::cut_steps(&PoolSizes::LAPTOP);
    let (entry, code) = steps.iter().find(|s| s.0 == "cull").unwrap();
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
    let buffer = |contents: &[u8], usage| {
        device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: None,
            contents,
            usage: usage | wgpu::BufferUsages::COPY_SRC,
        })
    };
    let store = |bytes: &[u8]| buffer(bytes, wgpu::BufferUsages::STORAGE);
    let frame = FrameRow {
        planes: [[0.0, 0.0, 0.0, 1.0]; 5], // everything is in view
        ..Zeroable::zeroed()
    };
    let instances: Vec<InstanceRow> = seeds
        .iter()
        .map(|&seed| InstanceRow {
            transform: [1., 0., 0., 0., 0., 1., 0., 0., 0., 0., 1., 0.],
            seed,
            ..Zeroable::zeroed()
        })
        .collect();
    let rows: Vec<PlacedRow> = placed
        .iter()
        .map(|&(cluster, instance)| PlacedRow {
            cluster,
            instance,
            material: 0xffff_0000,
            bits: 0,
        })
        .collect();
    let seen = store(bytemuck::cast_slice(&vec![
        SeenRow::default();
        WARM + rows.len()
    ]));
    let all = [
        buffer(bytemuck::bytes_of(&frame), wgpu::BufferUsages::UNIFORM),
        store(bytemuck::cast_slice(pages)),
        store(bytemuck::cast_slice(&rows)),
        store(&[0; size_of::<CellRow>() * 4]),
        store(bytemuck::cast_slice(&instances)),
        store(&[0; size_of::<LampRow>()]),
        store(bytemuck::cast_slice(&[
            0u32,
            0,
            0,
            rows.len() as u32,
            0,
            0,
            0,
            0,
        ])),
        seen.clone(),
        store(&[0; LIST_WORDS as usize * 4]),
    ];
    let entries: Vec<_> = [0, 1, 3, 4, 5, 6, 7, 8, 9]
        .into_iter()
        .zip(&all)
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
    // Nothing is hidden in this frame, but the step wants to have what would tell.
    let cover = device.create_texture(&wgpu::TextureDescriptor {
        label: None,
        size: Default::default(),
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: wgpu::TextureFormat::R32Float,
        usage: wgpu::TextureUsages::TEXTURE_BINDING,
        view_formats: &[],
        texture_binding_view_dimension: None,
    });
    let cover = cover.create_view(&Default::default());
    let hidden = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: None,
        layout: &pipeline.get_bind_group_layout(1),
        entries: &[wgpu::BindGroupEntry {
            binding: 0,
            resource: wgpu::BindingResource::TextureView(&cover),
        }],
    });
    let back = device.create_buffer(&wgpu::BufferDescriptor {
        label: None,
        size: seen.size(),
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
    encoder.copy_buffer_to_buffer(&seen, 0, &back, 0, seen.size());
    queue.submit([encoder.finish()]);
    back.slice(..)
        .map_async(wgpu::MapMode::Read, |r| r.expect("map"));
    device
        .poll(wgpu::PollType::wait_indefinitely())
        .expect("poll");
    let seen: Vec<SeenRow> =
        bytemuck::pod_collect_to_vec(&back.slice(..).get_mapped_range().expect("mapped")[..]);
    let ties: BTreeMap<_, _> = seen[WARM..]
        .iter()
        .map(|s| ((s.cluster, s.instance), s.tie))
        .collect();
    assert_eq!(ties.len(), placed.len(), "each is seen once");
    Some(ties)
}

/// A page with this number in its file, and a cluster of each of these materials.
fn page(number: u32, materials: &[u32]) -> Vec<u32> {
    let mut page = vec![0; PAGE];
    page[1] = number;
    for (n, (c, material)) in page[16..].chunks_mut(16).zip(materials).enumerate() {
        c[3] = 1f32.to_bits();
        c[10] = 127 << 24; // seen from everywhere
        c[11] = (n as u32) << 22;
        c[12] = 1 << 8 | material << 16; // one triangle
    }
    page
}

/// The first word of cluster `n` in the page at `slot`.
fn at(slot: usize, n: usize) -> u32 {
    (slot * PAGE + 16 + n * 16) as u32
}

#[test]
fn the_same_sheet_wins_wherever_its_page_lies() {
    const BAKED: u32 = 0xffff;
    let fine = [3, 4, BAKED, BAKED];
    // One page in two places, and between them the coarser shape of the same sheets.
    let pages = [
        page(77, &fine),
        page(12, &[4, 3]),
        page(5, &[]),
        page(77, &fine),
    ]
    .concat();
    let seeds = [0.5, 0.25, 0.126];
    let mut placed = Vec::new();
    for copy in 0..seeds.len() as u32 {
        placed.extend(
            [0, 3]
                .iter()
                .flat_map(|&p| (0..4).map(move |n| (at(p, n), copy))),
        );
        placed.extend([(at(1, 0), copy), (at(1, 1), copy)]);
    }
    let Some(ties) = ties(&pages, &seeds, &placed) else {
        return eprintln!("no graphics card, so nothing was tested");
    };
    // The upper 24 bits are the key that gives it its place in its list, `KEYED` in wgsl/cut.wgsl among them.
    let keys = |t: &u32| t >> 8;
    assert!(ties.values().map(keys).all(|k| k >= 0x80_0000));
    for (&(cluster, copy), tie) in &ties {
        let same = ties.iter().filter(|(_, t)| keys(t) == keys(tie));
        let slot = cluster as usize / PAGE;
        let twin = |c: u32| {
            c % PAGE as u32 == cluster % PAGE as u32
                && [slot, 3 - slot].contains(&(c as usize / PAGE))
        };
        assert!(
            same.clone().all(|(&(c, i), _)| i == copy && twin(c)),
            "cluster {cluster}, copy {copy}"
        );
        assert_eq!(same.count(), if slot == 1 { 1 } else { 2 });
    }
    let ties: BTreeMap<_, _> = ties.iter().map(|(&k, t)| (k, t & 255)).collect();
    for copy in 0..seeds.len() as u32 {
        let of = |slot, n| ties[&(at(slot, n), copy)];
        for n in 0..4 {
            assert_eq!(of(0, n), of(3, n), "cluster {n}, copy {copy}");
        }
        // Material 4 wins over 3, in both steps and against the other step.
        for (four, three) in [
            ((0, 1), (0, 0)),
            ((1, 0), (1, 1)),
            ((0, 1), (1, 1)),
            ((1, 0), (0, 0)),
        ] {
            assert!(of(four.0, four.1) > of(three.0, three.1), "copy {copy}");
        }
        assert_ne!(of(0, 2), of(0, 3), "two that have lost their material");
    }
    // Two copies of one thing that overlap.
    assert_ne!(ties[&(at(0, 0), 0)], ties[&(at(0, 0), 2)]);
}
