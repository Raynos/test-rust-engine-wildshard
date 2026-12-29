//! Dark lines where things meet, wgsl/contact.wgsl: a corner is darker, and flat ground, an edge against the sky, what is
//! far away and what is bright stay as they are. On this machine's own card; without one the test says so and passes.

use wgpu::util::DeviceExt as _;

const EDGE: u32 = 64;
const NEAR: f32 = 0.1;
const FOCAL: f32 = 800.0;

/// What `ws_contact` multiplies light of this brightness by, for each pixel of a picture whose depth is `metres`, WGSL that says
/// from `x` and `y`, counted from the middle, how far away it is.
fn lines(metres: &str, strength: f32, light: f32) -> Option<Vec<f32>> {
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).ok()?;
    let code = format!(
        "{}
        @fragment fn probe(@builtin(position) at: vec4f) -> @location(0) vec4f {{
          return vec4f(ws_contact(vec2i(at.xy), vec3f({light:?})), 1.0);
        }}
        @fragment fn shape(@builtin(position) at: vec4f) -> @builtin(frag_depth) f32 {{
          let x = at.x - {half:?}; let y = at.y - {half:?};
          return {NEAR:?} / ({metres});
        }}",
        gpu::wgsl::contact(),
        half = EDGE as f32 / 2.0,
    );
    let module = device.create_shader_module(wgpu::ShaderModuleDescriptor { label: None, source: wgpu::ShaderSource::Wgsl(code.into()) });
    let picture = |format, samples, usage| {
        let size = wgpu::Extent3d { width: EDGE, height: EDGE, depth_or_array_layers: 1 };
        let (mip_level_count, dimension) = (1, wgpu::TextureDimension::D2);
        let d = wgpu::TextureDescriptor { label: None, size, mip_level_count, sample_count: samples, dimension, format, usage, view_formats: &[], texture_binding_view_dimension: None };
        device.create_texture(&d)
    };
    let drawn = wgpu::TextureUsages::RENDER_ATTACHMENT;
    let depth = picture(wgpu::TextureFormat::Depth32Float, 4, drawn | wgpu::TextureUsages::TEXTURE_BINDING);
    let out = picture(wgpu::TextureFormat::Rgba32Float, 1, drawn | wgpu::TextureUsages::COPY_SRC);
    let [depth, seen] = [&depth, &out].map(|t| t.create_view(&Default::default()));
    let pipeline = |entry, samples, targets: &[Option<wgpu::ColorTargetState>], depth_stencil| {
        device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: None,
            layout: None,
            vertex: wgpu::VertexState { module: &module, entry_point: Some("vs"), compilation_options: Default::default(), buffers: &[] },
            primitive: Default::default(),
            depth_stencil,
            multisample: wgpu::MultisampleState { count: samples, ..Default::default() },
            fragment: Some(wgpu::FragmentState { module: &module, entry_point: Some(entry), compilation_options: Default::default(), targets }),
            multiview_mask: None,
            cache: None,
        })
    };
    let deep = wgpu::DepthStencilState {
        format: wgpu::TextureFormat::Depth32Float,
        depth_write_enabled: Some(true),
        depth_compare: Some(wgpu::CompareFunction::Always),
        stencil: Default::default(),
        bias: Default::default(),
    };
    let shape = pipeline("shape", 4, &[], Some(deep));
    let probe = pipeline("probe", 1, &[Some(wgpu::TextureFormat::Rgba32Float.into())], None);
    // Every row of the looks says how large the picture is; the step reads only the one that is meant for it.
    let looks = [[EDGE as f32, EDGE as f32, 1.0, 1.0]; 37];
    let uniform = |b: &[u8]| device.create_buffer_init(&wgpu::util::BufferInitDescriptor { label: None, contents: b, usage: wgpu::BufferUsages::UNIFORM });
    let (looks, row) = (uniform(bytemuck::cast_slice(&looks)), uniform(bytemuck::cast_slice(&[strength, NEAR, FOCAL, 0.0])));
    let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: None,
        layout: &probe.get_bind_group_layout(0),
        entries: &[
            wgpu::BindGroupEntry { binding: 6, resource: looks.as_entire_binding() },
            wgpu::BindGroupEntry { binding: 7, resource: wgpu::BindingResource::TextureView(&depth) },
            wgpu::BindGroupEntry { binding: 8, resource: row.as_entire_binding() },
        ],
    });
    let bytes = (EDGE * EDGE * 16) as u64;
    let usage = wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST;
    let back = device.create_buffer(&wgpu::BufferDescriptor { label: None, size: bytes, usage, mapped_at_creation: false });
    let mut encoder = device.create_command_encoder(&Default::default());
    {
        let depth_ops = Some(wgpu::Operations { load: wgpu::LoadOp::Clear(0.0), store: wgpu::StoreOp::Store });
        let attached = wgpu::RenderPassDepthStencilAttachment { view: &depth, depth_ops, stencil_ops: None };
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor { depth_stencil_attachment: Some(attached), ..Default::default() });
        pass.set_pipeline(&shape);
        pass.draw(0..3, 0..1);
    }
    {
        let target = wgpu::RenderPassColorAttachment { view: &seen, depth_slice: None, resolve_target: None, ops: Default::default() };
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor { color_attachments: &[Some(target)], ..Default::default() });
        pass.set_pipeline(&probe);
        pass.set_bind_group(0, &group, &[]);
        pass.draw(0..3, 0..1);
    }
    let layout = wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(EDGE * 16), rows_per_image: None };
    encoder.copy_texture_to_buffer(out.as_image_copy(), wgpu::TexelCopyBufferInfo { buffer: &back, layout }, out.size());
    queue.submit([encoder.finish()]);
    back.slice(..).map_async(wgpu::MapMode::Read, |r| r.expect("map"));
    device.poll(wgpu::PollType::wait_indefinitely()).expect("poll");
    let all: Vec<[f32; 4]> = bytemuck::pod_collect_to_vec(&back.slice(..).get_mapped_range().expect("mapped")[..]);
    Some(all.into_iter().map(|c| c[1]).collect())
}

/// The darkest of the pixels that lie 20 or more from the rim.
fn darkest(all: &[f32]) -> f32 {
    let inner = (20..EDGE - 20).flat_map(|y| (20..EDGE - 20).map(move |x| all[(y * EDGE + x) as usize]));
    inner.fold(1.0, f32::min)
}

#[test]
fn only_a_corner_gets_a_dark_line() {
    // Two walls that meet in the middle, 4 m away, and come nearer to both sides: as steep as walls at a right angle.
    let corner = "4.0 - abs(x) * 0.005";
    let Some(all) = lines(corner, 1.0, 0.2) else {
        return eprintln!("no graphics card, so nothing was tested");
    };
    let dark = darkest(&all);
    assert!((0.47..0.9).contains(&dark), "in the corner {dark}");
    let middle = &all[(EDGE / 2 * EDGE) as usize..][..EDGE as usize];
    assert!(middle[31] < 0.9 && middle[31] < middle[22] && middle[31] < middle[41], "darkest where they meet: {middle:?}");
    let same = |metres, strength, light, what| {
        let least = darkest(&lines(metres, strength, light).unwrap());
        assert!(least > 0.995, "{what}: {least}");
    };
    same(corner, 0.0, 0.2, "a strength of 0");
    same(corner, 1.0, 3.0, "bright light");
    same("50.0 - abs(x) * 0.06", 1.0, 0.2, "a corner 50 m away");
    same("4.0", 1.0, 0.2, "a wall that faces the eye");
    same("1.0 / (0.25 + x * 0.002)", 1.0, 0.2, "a plane that leans away");
    same("select(4.0, 1e6, x > 0.0)", 1.0, 0.2, "an edge against the sky");
    same("4.0 + abs(x) * 0.005", 1.0, 0.2, "a corner that sticks out");
}
