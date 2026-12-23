//! Draws a body with the real shader on this machine's own card. Without one the test says so and passes.
//!
//! For a picture: `HERO_LOOK=<folder> cargo test -p gpu --test hero look`. The folder holds `rook.wshero`
//! and `rook.rgba`, the raw pixels of its picture, and gets `look.rgba`, 900 x 700.

use bytemuck::Zeroable;
use glam::{Quat, Vec3};
use gpu::hero::{CORNER, HeroRow, SUN_SIDE, Stand, code};
use gpu::rows::{LampRow, SkyView, View, ZoneRow};
use hero::{Hero, MOST_BONES, Matrix, Motion, Player};
use wgpu::util::DeviceExt as _;

const POST: &[u8] = include_bytes!("../../hero/tests/post.wshero");
const LIGHT: wgpu::TextureFormat = wgpu::TextureFormat::Rgba8UnormSrgb;
const DEPTH: wgpu::TextureFormat = wgpu::TextureFormat::Depth32Float;

/// A clear morning.
fn morning() -> ZoneRow {
    let sun = Vec3::new(0.5, 0.65, 0.45).normalize();
    ZoneRow {
        sun_dir: sun.extend(0.0).into(),
        sun_col: [3.0, 2.8, 2.4, 1.0],
        sky_zenith: [0.2, 0.4, 0.8, 0.0],
        sky_horizon: [0.6, 0.7, 0.8, 0.0],
        sky_ground: [0.3, 0.28, 0.25, 0.5],
        amb_up: [1.0, 1.1, 1.3, 0.0],
        amb_down: [0.5, 0.45, 0.4, 0.0],
        box_min: ZoneRow::NO_EDGE.map(|v| -v),
        box_max: ZoneRow::NO_EDGE,
        ..Default::default()
    }
}

struct Shot<'a> {
    hero: &'a Hero,
    file: &'a [u8],
    /// Raw pixels, with the picture's width and height.
    picture: (&'a [u8], [u32; 2]),
    bones: [Matrix; MOST_BONES],
    stand: Stand,
    size: [u32; 2],
    turn: Quat,
}

/// On grey ground without any: whatever isn't drawn on stays 0.5.
fn shoot(s: &Shot) -> Option<Vec<[u8; 4]>> {
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).ok()?;
    let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: None,
        source: wgpu::ShaderSource::Wgsl(code().into()),
    });
    let format = |name: &str| match name {
        "uint16x4" => wgpu::VertexFormat::Uint16x4,
        "snorm16x2" => wgpu::VertexFormat::Snorm16x2,
        "unorm16x2" => wgpu::VertexFormat::Unorm16x2,
        "uint8x4" => wgpu::VertexFormat::Uint8x4,
        "unorm8x4" => wgpu::VertexFormat::Unorm8x4,
        _ => panic!("{name}"),
    };
    let attributes: Vec<_> = (0..)
        .zip(CORNER)
        .map(|(i, (name, at))| wgpu::VertexAttribute {
            format: format(name),
            offset: at.into(),
            shader_location: i,
        })
        .collect();
    let corners = [Some(wgpu::VertexBufferLayout {
        array_stride: hero::VERTEX as u64,
        step_mode: wgpu::VertexStepMode::Vertex,
        attributes: &attributes,
    })];
    let pipeline = |vertex: &str, fragment: Option<(&str, bool)>, compare| {
        let blend = fragment.is_some_and(|f| f.1).then_some(wgpu::BlendState {
            color: wgpu::BlendComponent {
                src_factor: wgpu::BlendFactor::Zero,
                dst_factor: wgpu::BlendFactor::Src,
                operation: wgpu::BlendOperation::Add,
            },
            alpha: wgpu::BlendComponent::OVER,
        });
        let targets = [Some(wgpu::ColorTargetState {
            format: LIGHT,
            blend,
            write_mask: wgpu::ColorWrites::ALL,
        })];
        device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some(vertex),
            layout: None,
            vertex: wgpu::VertexState {
                module: &module,
                entry_point: Some(vertex),
                compilation_options: Default::default(),
                buffers: if vertex == "vs_ground" { &[] } else { &corners },
            },
            fragment: fragment.map(|(entry, _)| wgpu::FragmentState {
                module: &module,
                entry_point: Some(entry),
                compilation_options: Default::default(),
                targets: &targets,
            }),
            primitive: Default::default(),
            depth_stencil: Some(wgpu::DepthStencilState {
                format: DEPTH,
                depth_write_enabled: Some(vertex != "vs_ground"),
                depth_compare: Some(compare),
                stencil: Default::default(),
                bias: Default::default(),
            }),
            multisample: Default::default(),
            multiview_mask: None,
            cache: None,
        })
    };
    use wgpu::CompareFunction::{Greater, Less};
    let sun = pipeline("vs_sun", None, Less);
    let ground = pipeline("vs_ground", Some(("fs_ground", true)), Greater);
    let body = pipeline("vs_body", Some(("fs_body", false)), Greater);

    let buffer = |contents: &[u8], usage| {
        let mut whole = contents.to_vec();
        whole.resize(contents.len().next_multiple_of(4), 0);
        device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: None,
            contents: &whole,
            usage,
        })
    };
    let (uniform, storage) = (wgpu::BufferUsages::UNIFORM, wgpu::BufferUsages::STORAGE);
    let view = View {
        cell: [0, 0],
        pos: Vec3::ZERO,
        rotation: s.turn,
        fov_y: 0.6,
        near: 0.1,
        skies: [SkyView::default(); 4],
        sky_look: 0.0,
        time: 0.0,
        blend: (0.0, 0.0),
        holes: None,
        show_missing: false,
        lose_near: false,
        reach: 1.0,
        soft: [0.0; 3],
        plants: (0.0, 0.0),
        test: (0, 0),
        crowns: 0,
        names: false,
        detail_from: Vec3::ZERO,
        hiding: false,
    };
    let frame = buffer(bytemuck::bytes_of(&view.row(s.size[0], s.size[1])), uniform);
    let zones = buffer(
        bytemuck::cast_slice(&[ZoneRow::default(), morning()]),
        storage,
    );
    let live = buffer(&[0; 16], storage);
    let lamps = buffer(bytemuck::bytes_of(&LampRow::zeroed()), storage);
    let mut row = HeroRow::new(s.hero).unwrap();
    row.stand(&s.stand);
    row.bones = s.bones;
    let row = buffer(bytemuck::bytes_of(&row), uniform);
    let corners = buffer(&s.file[s.hero.corners.clone()], wgpu::BufferUsages::VERTEX);
    let indexes = buffer(&s.file[s.hero.indexes.clone()], wgpu::BufferUsages::INDEX);

    let texture = |[width, height]: [u32; 2], format, usage| {
        device.create_texture(&wgpu::TextureDescriptor {
            label: None,
            size: wgpu::Extent3d {
                width,
                height,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format,
            usage,
            view_formats: &[],
            texture_binding_view_dimension: None,
        })
    };
    use wgpu::TextureUsages as U;
    let picture = texture(s.picture.1, LIGHT, U::TEXTURE_BINDING | U::COPY_DST);
    let [width, height] = s.picture.1;
    queue.write_texture(
        picture.as_image_copy(),
        s.picture.0,
        wgpu::TexelCopyBufferLayout {
            offset: 0,
            bytes_per_row: Some(width * 4),
            rows_per_image: None,
        },
        wgpu::Extent3d {
            width,
            height,
            depth_or_array_layers: 1,
        },
    );
    let shadow = texture(
        [SUN_SIDE; 2],
        DEPTH,
        U::TEXTURE_BINDING | U::RENDER_ATTACHMENT,
    );
    let light = texture(s.size, LIGHT, U::RENDER_ATTACHMENT | U::COPY_SRC);
    let far = texture(s.size, DEPTH, U::RENDER_ATTACHMENT);
    let [picture, shadow, seen, far] =
        [&picture, &shadow, &light, &far].map(|t| t.create_view(&Default::default()));
    let linear = wgpu::SamplerDescriptor {
        mag_filter: wgpu::FilterMode::Linear,
        min_filter: wgpu::FilterMode::Linear,
        ..Default::default()
    };
    let smooth = device.create_sampler(&linear);
    let nearer = device.create_sampler(&wgpu::SamplerDescriptor {
        compare: Some(wgpu::CompareFunction::LessEqual),
        ..linear
    });
    // Each pipeline has only what it reads.
    let bind = |p: &wgpu::RenderPipeline, group: u32, parts: &[u32]| {
        let entries: Vec<_> = parts
            .iter()
            .map(|&binding| wgpu::BindGroupEntry {
                binding,
                resource: match (group, binding) {
                    (0, 0) => frame.as_entire_binding(),
                    (0, 5) => zones.as_entire_binding(),
                    (0, 7) => live.as_entire_binding(),
                    (0, 14) => lamps.as_entire_binding(),
                    (1, 0) => row.as_entire_binding(),
                    (2, 0) => wgpu::BindingResource::TextureView(&picture),
                    (2, 1) => wgpu::BindingResource::Sampler(&smooth),
                    (2, 2) => wgpu::BindingResource::TextureView(&shadow),
                    (2, 3) => wgpu::BindingResource::Sampler(&nearer),
                    _ => panic!("{group} {binding}"),
                },
            })
            .collect();
        device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: None,
            layout: &p.get_bind_group_layout(group),
            entries: &entries,
        })
    };
    let depth = |view, clear| wgpu::RenderPassDepthStencilAttachment {
        view,
        depth_ops: Some(wgpu::Operations {
            load: wgpu::LoadOp::Clear(clear),
            store: wgpu::StoreOp::Store,
        }),
        stencil_ops: None,
    };
    let level = s.hero.levels[0].indexes.clone();
    let mut encoder = device.create_command_encoder(&Default::default());
    {
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            depth_stencil_attachment: Some(depth(&shadow, 1.0)),
            ..Default::default()
        });
        pass.set_pipeline(&sun);
        pass.set_bind_group(0, &bind(&sun, 0, &[5]), &[]);
        pass.set_bind_group(1, &bind(&sun, 1, &[0]), &[]);
        pass.set_vertex_buffer(0, corners.slice(..));
        pass.set_index_buffer(indexes.slice(..), wgpu::IndexFormat::Uint16);
        pass.draw_indexed(level.clone(), 0, 0..1);
    }
    {
        let grey = wgpu::Color {
            r: 0.5,
            g: 0.5,
            b: 0.5,
            a: 1.0,
        };
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: &seen,
                depth_slice: None,
                resolve_target: None,
                ops: wgpu::Operations {
                    load: wgpu::LoadOp::Clear(grey),
                    store: wgpu::StoreOp::Store,
                },
            })],
            depth_stencil_attachment: Some(depth(&far, 0.0)),
            ..Default::default()
        });
        pass.set_pipeline(&ground);
        pass.set_bind_group(0, &bind(&ground, 0, &[0, 5]), &[]);
        pass.set_bind_group(1, &bind(&ground, 1, &[0]), &[]);
        pass.set_bind_group(2, &bind(&ground, 2, &[2, 3]), &[]);
        pass.draw(0..6, 0..1);
        pass.set_pipeline(&body);
        pass.set_bind_group(0, &bind(&body, 0, &[0, 5, 7, 14]), &[]);
        pass.set_bind_group(1, &bind(&body, 1, &[0]), &[]);
        pass.set_bind_group(2, &bind(&body, 2, &[0, 1, 2, 3]), &[]);
        pass.set_vertex_buffer(0, corners.slice(..));
        pass.set_index_buffer(indexes.slice(..), wgpu::IndexFormat::Uint16);
        pass.draw_indexed(level, 0, 0..1);
    }
    let wide = (s.size[0] * 4).next_multiple_of(256);
    let back = device.create_buffer(&wgpu::BufferDescriptor {
        label: None,
        size: u64::from(wide * s.size[1]),
        usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    encoder.copy_texture_to_buffer(
        light.as_image_copy(),
        wgpu::TexelCopyBufferInfo {
            buffer: &back,
            layout: wgpu::TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(wide),
                rows_per_image: None,
            },
        },
        light.size(),
    );
    queue.submit([encoder.finish()]);
    back.slice(..)
        .map_async(wgpu::MapMode::Read, |r| r.unwrap());
    device.poll(wgpu::PollType::wait_indefinitely()).unwrap();
    let bytes = back.slice(..).get_mapped_range().unwrap().to_vec();
    let rows = bytes.chunks(wide as usize);
    let pixels = rows.flat_map(|r| r[..s.size[0] as usize * 4].as_chunks::<4>().0.to_vec());
    Some(pixels.collect())
}

/// 5.5 m behind and a little above, as the camera on foot.
fn stand(yaw: f32, shows: f32) -> (Stand, Quat) {
    let turn = Quat::from_rotation_x(-0.25);
    let from_camera = -(turn * Vec3::Z * 6.5) - Vec3::Y * 0.95;
    let stand = Stand {
        feet: Vec3::new(3.0, 1.0, -7.0),
        from_camera,
        yaw,
        space: 1,
        light: [1.0, 1.0],
        ground: Some((0.0, Vec3::Y)),
        lamps: [0; 3],
        shows,
    };
    (stand, turn)
}

#[test]
fn the_shader_is_valid() {
    let code = code();
    let module = naga::front::wgsl::parse_str(&code)
        .unwrap_or_else(|e| panic!("{}", e.emit_to_string(&code)));
    naga::valid::Validator::new(
        naga::valid::ValidationFlags::all(),
        naga::valid::Capabilities::all(),
    )
    .validate(&module)
    .unwrap_or_else(|e| panic!("{}", e.emit_to_string(&code)));
    let (_, row) = module
        .types
        .iter()
        .find(|(_, t)| t.name.as_deref() == Some("HeroRow"))
        .unwrap();
    assert_eq!(
        row.inner.size(module.to_ctx()) as usize,
        size_of::<HeroRow>()
    );
}

#[test]
fn a_body_stands_where_it_should_and_lays_its_shadow() {
    let hero = Hero::read(POST).unwrap();
    let mut bones = [[[0.0; 4]; 3]; MOST_BONES];
    Player::new(&hero, 0.0).matrices(&hero, &mut bones);
    let white = [255; 16];
    let size = [160, 120];
    let shot = |shows, up: f32| {
        let (mut stand, turn) = stand(0.0, shows);
        stand.from_camera.y += up;
        stand.ground = Some((up, Vec3::Y));
        shoot(&Shot {
            hero: &hero,
            file: POST,
            picture: (&white, [2, 2]),
            bones,
            stand,
            size,
            turn,
        })
    };
    let Some(there) = shot(1.0, 0.0) else {
        return eprintln!("no graphics card here: nothing checked");
    };
    let grey = there[0];
    let differs = |p: &[[u8; 4]]| p.iter().filter(|p| p[..3] != grey[..3]).count();
    assert!(differs(&there) > 100, "only {} pixels", differs(&there));
    // Something is darker than the ground was: the shadow.
    let dark = there.iter().filter(|p| p[1] + 25 < grey[1]).count();
    assert!(dark > 20, "only {dark} pixels are in the shadow");
    assert_eq!(differs(&shot(0.0, 0.0).unwrap()), 0, "nothing of it shows");
    // The view turns with the body's place, so the post itself must have moved up.
    let top = |p: &[[u8; 4]]| p.iter().position(|p| p[..3] != grey[..3]).unwrap() / 160;
    assert!(top(&shot(1.0, 0.3).unwrap()) < top(&there));
}

#[test]
fn look() {
    let Ok(dir) = std::env::var("HERO_LOOK") else {
        return;
    };
    let file = std::fs::read(format!("{dir}/rook.wshero")).unwrap();
    let pixels = std::fs::read(format!("{dir}/rook.rgba")).unwrap();
    let hero = Hero::read(&file).unwrap();
    let mut out = Vec::new();
    for (yaw, speed) in [(std::f32::consts::PI, 0.0), (3.6, 5.0), (0.5, 10.0)] {
        let mut p = Player::new(&hero, yaw);
        let velocity = Quat::from_rotation_y(yaw) * Vec3::Z * speed;
        for _ in 0..70 {
            p.go(
                &hero,
                Motion {
                    velocity,
                    on_ground: true,
                },
                1.0 / 60.0,
            );
        }
        let mut bones = [[[0.0; 4]; 3]; MOST_BONES];
        p.matrices(&hero, &mut bones);
        let (stand, turn) = stand(p.yaw(), 1.0);
        let shot = Shot {
            hero: &hero,
            file: &file,
            picture: (&pixels, hero.picture_size.map(u32::from)),
            bones,
            stand,
            size: [700, 700],
            turn,
        };
        out.extend(shoot(&shot).unwrap());
    }
    std::fs::write(format!("{dir}/look.rgba"), out.as_flattened()).unwrap();
}
