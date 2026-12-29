//! Any lamp of a zone shines on what it reaches, whatever its number: `ws_lamp_put` in wgsl/world.wgsl. On this machine's
//! own card; without one the test says so and passes.

use bytemuck::Zeroable;
use gpu::rows::{
    CellRow, FrameRow, InstanceRow, LAMPS_AHEAD, LIST_WORDS, LampRow, NONE, PlacedRow, PoolSizes, SeenRow, WARM_CLUSTERS,
};
use wgpu::util::DeviceExt as _;

/// Where wgsl/cells.wgsl has the first zone, in words, and how long a page is.
const CELLS_AT: usize = 12_296;
const PAGE: usize = 4096;
/// In front of this zone's lamps stand so many of others.
const BEFORE: usize = 5_000;

/// The numbers of the lamps that shine on a ball of 1 m at each of these places, as a pixel's shader reads them.
fn shining(lamps: &[LampRow], places: &[[f32; 3]]) -> Option<Vec<Vec<usize>>> {
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).ok()?;
    let steps = gpu::wgsl::cut_steps(&PoolSizes::LAPTOP);
    let (_, cull) = steps.iter().find(|s| s.0 == "cull").unwrap();
    let code = format!(
        "{cull}
        @group(2) @binding(0) var<storage, read_write> told: array<vec4u>;
        @compute @workgroup_size(1) fn tell(@builtin(global_invocation_id) id: vec3u) {{
          let seen = ws_seen[WARM_CLUSTERS + id.x];
          told[id.x * 3u] = vec4u(seen.cluster, 0u, 0u, 0u);
          for (var n = 0u; n < 8u; n++) {{
            told[id.x * 3u + 1u + n / 4u][n % 4u] = ws_lamp_row(vec3u(seen.lamps, seen.lamp_base), n);
          }}
        }}"
    );
    naga::front::wgsl::parse_str(&code).unwrap_or_else(|e| panic!("{}", e.emit_to_string(&code)));
    let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: None,
        source: wgpu::ShaderSource::Wgsl(code.into()),
    });
    let pipeline = |entry| {
        device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
            label: None,
            layout: None,
            module: &module,
            entry_point: Some(entry),
            compilation_options: Default::default(),
            cache: None,
        })
    };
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
    let mut page = vec![0u32; PAGE];
    for (n, (c, at)) in page[16..].chunks_mut(16).zip(places).enumerate() {
        c[..3].copy_from_slice(&at.map(f32::to_bits));
        c[3] = 1f32.to_bits();
        c[10] = 127 << 24; // seen from everywhere
        c[11] = (n as u32) << 22;
        c[12] = 1 << 8 | 0xffff << 16; // one triangle, with the baked look
    }
    let placed: Vec<PlacedRow> = (0..places.len())
        .map(|n| PlacedRow {
            cluster: 16 + n as u32 * 16,
            instance: 0,
            material: 0xffff_0000, // the first zone of the table
            bits: NONE,
        })
        .collect();
    let zone = CellRow {
        materials: NONE,
        lamps: BEFORE as u32,
        lamp_count: lamps.len() as u32,
        ..Default::default()
    };
    let mut tables = vec![0u32; CELLS_AT];
    tables.extend_from_slice(bytemuck::cast_slice(&[zone]));
    let still = InstanceRow {
        transform: [1., 0., 0., 0., 0., 1., 0., 0., 0., 0., 1., 0.],
        ..Zeroable::zeroed()
    };
    let mut rows = vec![LampRow::zeroed(); BEFORE];
    rows.extend_from_slice(lamps);
    let seen = store(bytemuck::cast_slice(&vec![
        SeenRow::default();
        WARM_CLUSTERS as usize + places.len()
    ]));
    let done = [0, 0, 0, placed.len() as u32, 0, 0, 0, 0];
    let all = [
        (0, buffer(bytemuck::bytes_of(&frame), wgpu::BufferUsages::UNIFORM)),
        (1, store(bytemuck::cast_slice(&page))),
        (3, store(bytemuck::cast_slice(&placed))),
        (4, store(bytemuck::cast_slice(&tables))),
        (5, store(bytemuck::bytes_of(&still))),
        (6, store(bytemuck::cast_slice(&rows))),
        (7, store(bytemuck::cast_slice(&done))),
        (8, seen.clone()),
        (9, store(&[0; LIST_WORDS as usize * 4])),
    ];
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
    let out = store(&vec![0; places.len() * 48]);
    let group = |p: &wgpu::ComputePipeline, at: u32, entries: &[wgpu::BindGroupEntry<'_>]| {
        device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: None,
            layout: &p.get_bind_group_layout(at),
            entries,
        })
    };
    let entries: Vec<_> = all
        .iter()
        .map(|(binding, b)| wgpu::BindGroupEntry {
            binding: *binding,
            resource: b.as_entire_binding(),
        })
        .collect();
    let (cull, read) = (pipeline("cull"), pipeline("tell"));
    let of_cull = group(&cull, 0, &entries);
    let hidden = group(
        &cull,
        1,
        &[wgpu::BindGroupEntry {
            binding: 0,
            resource: wgpu::BindingResource::TextureView(&cover),
        }],
    );
    let of_read = group(
        &read,
        0,
        &[wgpu::BindGroupEntry {
            binding: 8,
            resource: seen.as_entire_binding(),
        }],
    );
    let to = group(
        &read,
        2,
        &[wgpu::BindGroupEntry {
            binding: 0,
            resource: out.as_entire_binding(),
        }],
    );
    let back = device.create_buffer(&wgpu::BufferDescriptor {
        label: None,
        size: out.size(),
        usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    let mut encoder = device.create_command_encoder(&Default::default());
    {
        let mut pass = encoder.begin_compute_pass(&Default::default());
        pass.set_pipeline(&cull);
        pass.set_bind_group(0, &of_cull, &[]);
        pass.set_bind_group(1, &hidden, &[]);
        pass.dispatch_workgroups(1, 1, 1);
        pass.set_pipeline(&read);
        pass.set_bind_group(0, &of_read, &[]);
        pass.set_bind_group(2, &to, &[]);
        pass.dispatch_workgroups(places.len() as u32, 1, 1);
    }
    encoder.copy_buffer_to_buffer(&out, 0, &back, 0, out.size());
    queue.submit([encoder.finish()]);
    back.slice(..).map_async(wgpu::MapMode::Read, |r| r.expect("map"));
    device.poll(wgpu::PollType::wait_indefinitely()).expect("poll");
    let words: Vec<[u32; 12]> =
        bytemuck::pod_collect_to_vec(&back.slice(..).get_mapped_range().expect("mapped")[..]);
    let mut found = vec![None; places.len()];
    for w in words {
        let lit = w[4..].iter().take_while(|&&row| row != 0).map(|&row| row as usize - 1 - BEFORE);
        found[(w[0] as usize - 16) / 16] = Some(lit.collect());
    }
    Some(found.into_iter().map(|f| f.expect("each is seen once")).collect())
}

#[test]
fn a_lamp_shines_whatever_its_number() {
    // A street of 1,400 lamps, 10 m apart, each lighting 1 m around it.
    let mut lamps: Vec<LampRow> = (0..1400)
        .map(|i| LampRow {
            pos: [i as f32 * 10.0, 0.0, 0.0],
            range: 1.0,
            ..Zeroable::zeroed()
        })
        .collect();
    // Twelve hang in one place, and in another the first of the file and two others.
    let (crowd, far) = ([0.0, 0.0, 500.0], [0.0, 0.0, 900.0]);
    for l in &mut lamps[300..312] {
        l.pos = crowd;
    }
    let ahead = LAMPS_AHEAD as usize;
    for i in [3, 700, 3 + ahead, 4 + ahead] {
        lamps[i].pos = far;
    }
    let street = [0, 1, 254, 255, 256, 549, 1399];
    let mut places: Vec<[f32; 3]> = street.iter().map(|&i| lamps[i].pos).collect();
    places.extend([crowd, far, [0.0, 0.0, -500.0]]);
    let Some(lit) = shining(&lamps, &places) else {
        return eprintln!("no graphics card, so nothing was tested");
    };
    for (n, i) in street.into_iter().enumerate() {
        assert_eq!(lit[n], [i], "lamp {i}");
    }
    let [crowd, far, dark] = &lit[street.len()..] else { unreachable!() };
    assert_eq!(*crowd, (300..308).collect::<Vec<_>>(), "the first eight in the file");
    assert_eq!(*far, [3, 700, 3 + ahead], "what is further behind the first than the row can say stays dark");
    assert!(dark.is_empty());
}
