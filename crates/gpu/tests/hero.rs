//! Draws a body with the real shader on this machine's own card. Without one the test says so and passes.
//!
//! For a picture: `HERO_LOOK=<folder>/<hero> cargo test -p gpu --test hero look`. The folder holds `<hero>.wshero`
//! and `<hero>.rgba`, the raw pixels of its picture, and gets `<hero>-look.rgba`, 700 x 700 five times.

use bytemuck::Zeroable;
use glam::{Quat, Vec3};
use gpu::crowd::{Asks, CrowdKind, CrowdRow};
use gpu::hero::{
    CORNER, DIPS, FALLS, FALLS_ON, FOUND, HeroRow, KEPT, Part, SUN_SIDE, Stand, WATER, code,
    heave_code, is_spirit, light_code,
};
use gpu::names::NameRow;
use gpu::wgsl::{Alpha, ZoneShader, group};
use gpu::rows::{CELL_METRES, InstanceRow, LampRow, SeenRow, SkyView, View, ZoneRow};
use hero::{Hero, MOST_BONES, Matrix, Motion, Player};
use wgpu::util::DeviceExt as _;

const POST: &[u8] = include_bytes!("../../hero/tests/post.wshero");
const LIGHT: wgpu::TextureFormat = wgpu::TextureFormat::Rgba8UnormSrgb;
const DEPTH: wgpu::TextureFormat = wgpu::TextureFormat::Depth32Float;
/// As the page draws, where the card can.
const SAMPLES: u32 = 4;

fn to_sun() -> Vec3 {
    Vec3::new(0.5, 0.65, 0.45).normalize()
}
/// A clear morning.
fn morning() -> ZoneRow {
    ZoneRow {
        sun_dir: to_sun().extend(0.0).into(),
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

/// From the corner of a cell.
fn view(rotation: Quat) -> View {
    View {
        cell: [0, 0],
        pos: Vec3::ZERO,
        rotation,
        fov_y: 0.6,
        near: 0.1,
        skies: [SkyView::default(); 4],
        sky_look: 0.0,
        heaven: Default::default(),
        air: Default::default(),
        mist: None,
        time: 0.0,
        blend: (0.0, 0.0),
        holes: None,
        show_missing: false,
        signs_far: false,
        lose_near: false,
        reach: 1.0,
        soft: [0.0; 3],
        plants: (0.0, 0.0),
        test: (0, 0),
        crowns: 0,
        names: false,
        detail_from: Vec3::ZERO,
        copies_to: 1.0,
        whole_to: 0.0,
        hiding: false,
        two_passes: false,
        trunks: None,
        sun: None,
        sun_number: 0,
        sun_from: gpu::sun::ABOVE,
        sun_there: 1.0,
        sun_always: false,
        sun_edge: 4096,
        contact: 0.0,
        shafts: None,
        beams: None,
        high: 0.0,
        settle: false,
        blades: 0.0,
    }
}

/// The sky's own picture, which has one colour here, and the code of its look.
const SKY: [u8; 4] = [40, 230, 90, 255];
const SKY_LOOK: f32 = 0.25;
/// Seen from a zone whose haze lies on what stands past its border, which is 3 m ahead of the eye: nothing shows through
/// there, only the sky.
fn from_a_haze(mut view: View) -> View {
    view.sky_look = SKY_LOOK;
    view.skies[1] = SkyView {
        from: [0.0, CELL_METRES * 0.5 - 3.0],
        beyond: [1.0, 5.0, 0.0, 120.0],
        row: hazy(),
        ..Default::default()
    };
    view
}
/// The zone with that haze, for `ws_zones[0]`.
fn hazy() -> ZoneRow {
    ZoneRow {
        sun_col: [0.0, 0.0, 0.0, 1.0],
        fog: [0.1, 0.2, 0.4, 0.02],
        ..Default::default()
    }
}

/// Glowfen's, with a small moon.
fn night() -> ZoneRow {
    ZoneRow {
        sun_col: [0.22, 0.3, 0.55, 1.15],
        sky_zenith: [0.0015, 0.0024, 0.008, 0.0],
        sky_horizon: [0.011, 0.023, 0.069, 0.0],
        sky_ground: [0.003, 0.006, 0.014, 0.5],
        amb_up: [0.05, 0.11, 0.29, 0.0],
        amb_down: [0.045, 0.115, 0.09, 0.0],
        ..morning()
    }
}

struct Shot<'a> {
    zone: ZoneRow,
    hero: &'a Hero,
    file: &'a [u8],
    /// Raw pixels, with the picture's width and height.
    picture: (&'a [u8], [u32; 2]),
    bones: [Matrix; MOST_BONES],
    stand: Stand,
    size: [u32; 2],
    turn: Quat,
    /// As in `squares`.
    levels: &'a [(f32, u8)],
    /// How bright all is that isn't drawn on.
    grey: f64,
}
/// What a pipeline does to what is there.
#[derive(Clone, Copy, PartialEq)]
enum Does {
    Covers,
    Nothing,
    Multiplies,
    LiesOver,
}

fn depth(view: &wgpu::TextureView, clear: f32) -> wgpu::RenderPassDepthStencilAttachment<'_> {
    wgpu::RenderPassDepthStencilAttachment {
        view,
        depth_ops: Some(wgpu::Operations {
            load: wgpu::LoadOp::Clear(clear),
            store: wgpu::StoreOp::Store,
        }),
        stencil_ops: None,
    }
}
fn fades(fragment: Option<(&str, Does)>) -> bool {
    fragment.is_some_and(|(entry, _)| entry.ends_with("_edge"))
}

/// On squares that are grey, as is all else.
fn shoot(s: &Shot) -> Option<Vec<[u8; 4]>> {
    shoot_all(&[s])
}
/// More than one body at the same place, on the squares of the first.
fn shoot_all(shots: &[&Shot]) -> Option<Vec<[u8; 4]>> {
    shoot_from(shots, false)
}
/// `haze`: from another zone, as in `from_a_haze`.
fn shoot_from(shots: &[&Shot], haze: bool) -> Option<Vec<[u8; 4]>> {
    shoot_in(shots, haze, None)
}
/// The strips of the shadow picture round this view, all of them there.
fn lie(view: &View, frame: &mut gpu::rows::FrameRow) {
    let mut strips = gpu::sun::Strips::new(to_sun(), view.sun_edge);
    (0..gpu::sun::STRIPS as u64).for_each(|f| _ = strips.due(view, 80.0, f, 0, false));
    strips.lie(view, frame);
    frame.blend[3] = 80.0;
}
/// The picture of shadows: near the sun its depth is 1, and there something keeps the sun from all below.
fn sun_picture(device: &wgpu::Device, encoder: &mut wgpu::CommandEncoder, casts: Option<bool>) -> (wgpu::TextureView, wgpu::Sampler) {
    let strips = device.create_texture(&wgpu::TextureDescriptor {
        label: None,
        size: wgpu::Extent3d { width: 4, height: 4, depth_or_array_layers: gpu::sun::STRIPS as u32 },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: DEPTH,
        usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::RENDER_ATTACHMENT,
        view_formats: &[],
        texture_binding_view_dimension: None,
    });
    for layer in 0..gpu::sun::STRIPS as u32 {
        let one = strips.create_view(&wgpu::TextureViewDescriptor {
            dimension: Some(wgpu::TextureViewDimension::D2),
            base_array_layer: layer,
            array_layer_count: Some(1),
            ..Default::default()
        });
        let clear = if casts == Some(false) { 1.0 } else { 0.0 };
        encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            depth_stencil_attachment: Some(depth(&one, clear)),
            ..Default::default()
        });
    }
    let past = device.create_sampler(&wgpu::SamplerDescriptor {
        compare: Some(wgpu::CompareFunction::GreaterEqual),
        mag_filter: wgpu::FilterMode::Linear,
        min_filter: wgpu::FilterMode::Linear,
        ..Default::default()
    });
    (strips.create_view(&Default::default()), past)
}
/// `casts`: the zone takes its sun from the shadow picture, and all of that lies in the sun, or in the shade of something.
fn shoot_in(shots: &[&Shot], haze: bool, casts: Option<bool>) -> Option<Vec<[u8; 4]>> {
    let s = shots[0];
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
    use wgpu::CompareFunction::{Equal, Greater, Less};
    let pipeline = |vertex: &str, fragment: Option<(&str, Does)>, compare| {
        let does = fragment.map_or(Does::Nothing, |f| f.1);
        let factors = match does {
            Does::Multiplies => Some((wgpu::BlendFactor::Zero, wgpu::BlendFactor::Src)),
            Does::LiesOver => Some((wgpu::BlendFactor::One, wgpu::BlendFactor::OneMinusSrcAlpha)),
            _ => None,
        };
        let blend = factors.map(|(src_factor, dst_factor)| wgpu::BlendState {
            color: wgpu::BlendComponent {
                src_factor,
                dst_factor,
                operation: wgpu::BlendOperation::Add,
            },
            alpha: wgpu::BlendComponent::OVER,
        });
        let targets = [Some(wgpu::ColorTargetState {
            format: LIGHT,
            blend,
            write_mask: if does == Does::Nothing {
                wgpu::ColorWrites::empty()
            } else {
                wgpu::ColorWrites::ALL
            },
        })];
        device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some(vertex),
            layout: None,
            vertex: wgpu::VertexState {
                module: &module,
                entry_point: Some(vertex),
                compilation_options: Default::default(),
                buffers: if vertex == "vs_fallen" { &[] } else { &corners },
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
                // What fades into another body has none, nor what lies on another's.
                depth_write_enabled: Some(compare != Equal && !fades(fragment)),
                depth_compare: Some(compare),
                stencil: Default::default(),
                bias: Default::default(),
            }),
            multisample: wgpu::MultisampleState {
                count: if fragment.is_some() { SAMPLES } else { 1 },
                ..Default::default()
            },
            multiview_mask: None,
            cache: None,
        })
    };
    let sun = &pipeline("vs_sun", None, Less);
    let under = &pipeline("vs_fallen", Some(("fs_nothing", Does::Nothing)), Greater);
    let ground = &pipeline("vs_fallen", Some(("fs_fallen", Does::Multiplies)), Equal);
    // The pipelines of a body, each with what it reads of the first three groups. What is drawn after the sky
    // comes last.
    type Reads = [&'static [u32]; 3];
    type Drawn = Vec<(wgpu::RenderPipeline, Reads, bool)>;
    let body = |hero: &Hero| -> Drawn {
        let edge = |vertex, entry| pipeline(vertex, Some((entry, Does::LiesOver)), Greater);
        if is_spirit(hero) {
            let depth = Some(("fs_spirit_depth", Does::Nothing));
            let light = Some(("fs_spirit", Does::LiesOver));
            let lit: Reads = [&[0, 5, 10, 12], &[0, 1], &[0, 1]];
            vec![
                (
                    pipeline("vs_spirit", depth, Greater),
                    [&[0], &[0], &[0, 1]],
                    true,
                ),
                (pipeline("vs_spirit", light, Equal), lit, true),
                (edge("vs_spirit", "fs_spirit_edge"), lit, true),
            ]
        } else {
            let all = Some(("fs_body", Does::Covers));
            let reads: Reads = [&[0, 5, 7, 10, 12, 14], &[0, 1], &[0, 1, 2, 3]];
            vec![
                (pipeline("vs_body", all, Greater), reads, false),
                (
                    edge("vs_body", "fs_body_edge"),
                    [&[0, 5, 10, 12], &[0, 1], &[0, 1]],
                    true,
                ),
            ]
        }
    };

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
    let view = view(s.turn);
    let (view, first) = match haze {
        true => (from_a_haze(view), hazy()),
        false => (view, ZoneRow::default()),
    };
    let mut frame = view.row(s.size[0], s.size[1]);
    let mut zone_here = s.zone;
    if casts.is_some() {
        lie(&view, &mut frame);
        zone_here.light[1] = 1.0;
    }
    let frame = buffer(bytemuck::bytes_of(&frame), uniform);
    let zones = buffer(bytemuck::cast_slice(&[first, zone_here]), storage);
    let live = buffer(&[0; 16], storage);
    let lamps = buffer(bytemuck::bytes_of(&LampRow::zeroed()), storage);
    let texture = |[width, height]: [u32; 2], format, usage, samples| {
        device.create_texture(&wgpu::TextureDescriptor {
            label: None,
            size: wgpu::Extent3d {
                width,
                height,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: samples,
            dimension: wgpu::TextureDimension::D2,
            format,
            usage,
            view_formats: &[],
            texture_binding_view_dimension: None,
        })
    };
    use wgpu::TextureUsages as U;
    let light = texture(s.size, LIGHT, U::RENDER_ATTACHMENT | U::COPY_SRC, 1);
    let samples = texture(s.size, LIGHT, U::RENDER_ATTACHMENT, SAMPLES);
    let far = texture(s.size, DEPTH, U::RENDER_ATTACHMENT, SAMPLES);
    let [mixed, seen, far] = [&light, &samples, &far].map(|t| t.create_view(&Default::default()));
    let sky = texture([4, 4], LIGHT, U::TEXTURE_BINDING | U::COPY_DST, 1);
    queue.write_texture(
        sky.as_image_copy(),
        &SKY.repeat(16),
        wgpu::TexelCopyBufferLayout {
            offset: 0,
            bytes_per_row: Some(16),
            rows_per_image: None,
        },
        sky.size(),
    );
    let sky = sky.create_view(&Default::default());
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
    let mut encoder = device.create_command_encoder(&Default::default());
    let (strips, past) = sun_picture(&device, &mut encoder, casts);
    // What each body has of its own, and what is drawn of it: before the sky, and after.
    type Draw<'a> = Box<dyn Fn(&mut wgpu::RenderPass, bool) + 'a>;
    let mut draws: Vec<Draw> = Vec::new();
    for s in shots {
        let mut row = HeroRow::new(s.hero).unwrap();
        row.stand(&s.stand);
        row.bones = s.bones;
        row.shine(s.hero);
        let row = buffer(bytemuck::bytes_of(&row), uniform);
        let kept = buffer(&[0; KEPT], uniform | storage);
        let found = buffer(&[255; FOUND], storage);
        let [page, lists, clusters, copy, falls_on] = zone(&device, s.levels, None);
        let steps = light_steps(
            &device,
            &[
                (0, frame.clone()),
                (1, page.clone()),
                (3, lists),
                (4, clusters.clone()),
                (5, copy.clone()),
                (6, found),
                (7, kept.clone()),
                (8, row.clone()),
                (9, falls_on.clone()),
            ],
        );
        let corners = buffer(&s.file[s.hero.corners.clone()], wgpu::BufferUsages::VERTEX);
        let indexes = buffer(&s.file[s.hero.indexes.clone()], wgpu::BufferUsages::INDEX);

        let picture = texture(s.picture.1, LIGHT, U::TEXTURE_BINDING | U::COPY_DST, 1);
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
            1,
        );
        let [picture, shadow] = [&picture, &shadow].map(|t| t.create_view(&Default::default()));
        // Each pipeline has only what it reads.
        let bind = |p: &wgpu::RenderPipeline, group: u32, parts: &[u32]| {
            let entries: Vec<_> = parts
                .iter()
                .map(|&binding| wgpu::BindGroupEntry {
                    binding,
                    resource: match (group, binding) {
                        (0, 0) => frame.as_entire_binding(),
                        (0, 1) => page.as_entire_binding(),
                        (0, 3) => clusters.as_entire_binding(),
                        (0, 4) => copy.as_entire_binding(),
                        (0, 5) => zones.as_entire_binding(),
                        (0, 7) => live.as_entire_binding(),
                        (0, 10) => wgpu::BindingResource::Sampler(&smooth),
                        (0, 12) => wgpu::BindingResource::TextureView(&sky),
                        (0, 14) => lamps.as_entire_binding(),
                        (0, 15) => wgpu::BindingResource::TextureView(&strips),
                        (0, 16) => wgpu::BindingResource::Sampler(&past),
                        (1, 0) => row.as_entire_binding(),
                        (1, 1) => kept.as_entire_binding(),
                        (1, 2) => falls_on.as_entire_binding(),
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
        let level = s.hero.levels[0].indexes.clone();
        {
            let mut pass = encoder.begin_compute_pass(&Default::default());
            for (pipeline, group) in &steps {
                pass.set_pipeline(pipeline);
                pass.set_bind_group(0, group, &[]);
                pass.dispatch_workgroups(1, 1, 1);
            }
        }
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                depth_stencil_attachment: Some(depth(&shadow, 1.0)),
                ..Default::default()
            });
            pass.set_pipeline(sun);
            pass.set_bind_group(1, &bind(sun, 1, &[0]), &[]);
            pass.set_vertex_buffer(0, corners.slice(..));
            pass.set_index_buffer(indexes.slice(..), wgpu::IndexFormat::Uint16);
            pass.draw_indexed(level.clone(), 0, 0..1);
        }
        let groups = |p: &wgpu::RenderPipeline, reads: &[&[u32]]| -> Vec<_> {
            let some = (0..).zip(reads).filter(|(_, reads)| !reads.is_empty());
            some.map(|(n, reads)| (n, bind(p, n, reads))).collect()
        };
        let shades = [
            (under, groups(under, &[&[0, 1, 3, 4], &[0, 2]])),
            (
                ground,
                groups(ground, &[&[0, 1, 3, 4, 5, 10, 12, 15, 16], &[0, 2], &[2, 3]]),
            ),
        ];
        let body: Vec<_> = body(s.hero)
            .into_iter()
            .map(|(p, reads, late)| (groups(&p, &reads), p, late))
            .collect();
        draws.push(Box::new(move |pass, after| {
            for (pipeline, groups) in shades.iter().filter(|_| !after) {
                pass.set_pipeline(pipeline);
                groups
                    .iter()
                    .for_each(|(n, g)| pass.set_bind_group(*n, g, &[]));
                pass.draw_indirect(&falls_on, 0);
            }
            pass.set_vertex_buffer(0, corners.slice(..));
            pass.set_index_buffer(indexes.slice(..), wgpu::IndexFormat::Uint16);
            for (groups, pipeline, _) in body.iter().filter(|b| b.2 == after) {
                pass.set_pipeline(pipeline);
                groups
                    .iter()
                    .for_each(|(n, g)| pass.set_bind_group(*n, g, &[]));
                pass.draw_indexed(level.clone(), 0, 0..1);
            }
        }));
    }
    {
        let grey = wgpu::Color {
            r: s.grey,
            g: s.grey,
            b: s.grey,
            a: 1.0,
        };
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: &seen,
                depth_slice: None,
                resolve_target: Some(&mixed),
                ops: wgpu::Operations {
                    load: wgpu::LoadOp::Clear(grey),
                    store: wgpu::StoreOp::Store,
                },
            })],
            depth_stencil_attachment: Some(depth(&far, 0.0)),
            ..Default::default()
        });
        for after in [false, true] {
            draws.iter().for_each(|draw| draw(&mut pass, after));
        }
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
        to_sun: to_sun(),
        follow: 1.0,
        feet_lit: true,
        shows,
        board: 0.0,
        lifted: 0.0,
        part: Part::ALL,
        other: false,
    };
    (stand, turn)
}

#[test]
fn the_shaders_are_valid() {
    for (code, own, bytes) in [
        (code(), "HeroRow", size_of::<HeroRow>()),
        (code(), "HeroLight", KEPT),
        (light_code(), "Found", FOUND),
        (gpu::crowd::code(), "CrowdRow", size_of::<CrowdRow>()),
        (gpu::crowd::code(), "CrowdKind", size_of::<CrowdKind>()),
        (gpu::crowd::steps_code(), "CrowdAsks", size_of::<Asks>()),
        (gpu::bodies::code(gpu::bodies::PLAIN), "BodyNumbers", size_of::<format::life::Look>()),
        (gpu::bodies::code(gpu::bodies::PLAIN), "LivingSuns", size_of::<gpu::bodies::Casts>()),
        (gpu::bodies::falls_code(), "LivingSuns", size_of::<gpu::bodies::Casts>()),
        (gpu::names::code(), "NameRow", size_of::<NameRow>()),
    ] {
        let module = naga::front::wgsl::parse_str(&code)
            .unwrap_or_else(|e| panic!("{}", e.emit_to_string(&code)));
        naga::valid::Validator::new(
            naga::valid::ValidationFlags::all(),
            naga::valid::Capabilities::all(),
        )
        .validate(&module)
        .unwrap_or_else(|e| panic!("{}", e.emit_to_string(&code)));
        let named = |(_, t): &(_, &naga::Type)| t.name.as_deref() == Some(own);
        let (_, row) = module.types.iter().find(named).unwrap();
        assert_eq!(row.inner.size(module.to_ctx()) as usize, bytes, "{own}");
    }
}

/// The draw list that the water is on.
const LIST: u32 = 5;
/// A page with one square of 20 m round the middle at each of these heights, each a cluster. The baked sun grows with x from
/// 0 to 1, and the sky is what is given. Water is a mirror.
fn squares(levels: &[(f32, u8)], water: Option<f32>) -> (Vec<u32>, Vec<SeenRow>) {
    const POINTS: usize = 2048;
    const TRIANGLES: usize = 3072;
    let mut page = vec![0u32; 4096];
    page[4] = (POINTS as u32 * 4) << 16;
    page[5] = TRIANGLES as u32 * 4;
    // The first eight places are kept for something else.
    let mut seen = vec![SeenRow::zeroed(); 8];
    let wet = water.map(|high| (high, 0));
    for (n, &(high, sky)) in levels.iter().chain(&wet).enumerate() {
        let at = 64 + n * 16;
        for (i, v) in [0.0, high, 0.0, 15.0, -10.0, high, -10.0]
            .iter()
            .enumerate()
        {
            page[at + i] = f32::to_bits(*v);
        }
        page[at + 7] = 4; // steps of 1/16 m
        page[at + 11] = (n as u32 * 4) | (n as u32 * 2) << 10 | (n as u32 + 3) << 22;
        page[at + 12] = 2 << 8;
        // Every second one lights itself, as the ground of some zones does: it is ground all the same.
        page[at + 15] = if n % 2 == 1 { format::types::cluster_flags::UNLIT } else { 0 };
        for (i, (x, z)) in [(0, 0), (320, 0), (0, 320), (320, 320)]
            .into_iter()
            .enumerate()
        {
            let point = POINTS + (n * 4 + i) * 5;
            page[point] = x;
            page[point + 1] = z << 4;
            // Its way up is the second byte.
            page[point + 3] = 127 << 8 | (if x > 0 { 255 } else { 0 }) << 16 | u32::from(sky) << 24;
        }
        page[TRIANGLES + n * 2] = 2 << 8 | 1 << 16;
        page[TRIANGLES + n * 2 + 1] = 1 | 2 << 8 | 3 << 16;
        seen.push(SeenRow {
            cluster: at as u32,
            material: 65535 << 16,
            // A mirror that its own shader moves, on a list of its own.
            bits: if n == levels.len() { 0x8000 | 8 | LIST << 4 } else { 0 },
            lamps: [n as u32 + 1, 0],
            lamp_base: 70 + n as u32,
            ..Zeroable::zeroed()
        });
    }
    (page, seen)
}

/// `squares` on the card: pages, lists, clusters seen, copies, and what the shadow falls on.
fn zone(device: &wgpu::Device, levels: &[(f32, u8)], water: Option<f32>) -> [wgpu::Buffer; 5] {
    let (page, seen) = squares(levels, water);
    let mut lists = [0u32; 258];
    lists[256] = seen.len() as u32 - 8;
    let copy = InstanceRow {
        transform: [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0],
        space: 0xffff_0000,
        ..Zeroable::zeroed()
    };
    let mut falls_on = vec![0; FALLS.len() + FALLS_ON];
    falls_on[..FALLS.len()].copy_from_slice(&FALLS);
    let parts: [(&[u8], _); 5] = [
        (bytemuck::cast_slice(&page), wgpu::BufferUsages::empty()),
        (bytemuck::cast_slice(&lists), wgpu::BufferUsages::empty()),
        (bytemuck::cast_slice(&seen), wgpu::BufferUsages::COPY_DST),
        (bytemuck::bytes_of(&copy), wgpu::BufferUsages::empty()),
        (
            bytemuck::cast_slice(&falls_on),
            wgpu::BufferUsages::INDIRECT,
        ),
    ];
    parts.map(|(contents, more)| {
        device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: None,
            contents,
            usage: wgpu::BufferUsages::STORAGE | more,
        })
    })
}

/// `find` and `keep`, each with what it reads of these.
fn light_steps(
    device: &wgpu::Device,
    parts: &[(u32, wgpu::Buffer)],
) -> [(wgpu::ComputePipeline, wgpu::BindGroup); 2] {
    let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: None,
        source: wgpu::ShaderSource::Wgsl(light_code().into()),
    });
    [
        ("find", &[0, 1, 3, 4, 5, 6, 7, 8, 9][..]),
        ("keep", &[4, 6, 7, 8, 9]),
    ]
    .map(|(name, uses)| {
        let pipeline = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
            label: Some(name),
            layout: None,
            module: &module,
            entry_point: Some(name),
            compilation_options: Default::default(),
            cache: None,
        });
        let entries: Vec<_> = parts
            .iter()
            .filter(|(n, _)| uses.contains(n))
            .map(|(n, b)| wgpu::BindGroupEntry {
                binding: *n,
                resource: b.as_entire_binding(),
            })
            .collect();
        let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: None,
            layout: &pipeline.get_bind_group_layout(0),
            entries: &entries,
        });
        (pipeline, group)
    })
}

/// `heave` with the world and what belongs to the body.
fn heave_step(
    device: &wgpu::Device,
    code: &str,
    world: &[(u32, wgpu::Buffer)],
    own: &[(u32, wgpu::Buffer)],
) -> (wgpu::ComputePipeline, [wgpu::BindGroup; 2]) {
    let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: None,
        source: wgpu::ShaderSource::Wgsl(code.into()),
    });
    let pipeline = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
        label: Some("heave"),
        layout: None,
        module: &module,
        entry_point: Some("heave"),
        compilation_options: Default::default(),
        cache: None,
    });
    let bind = |group: u32, parts: &[(u32, wgpu::Buffer)]| {
        let entries: Vec<_> = (parts.iter())
            .map(|(n, b)| wgpu::BindGroupEntry {
                binding: *n,
                resource: b.as_entire_binding(),
            })
            .collect();
        device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: None,
            layout: &pipeline.get_bind_group_layout(group),
            entries: &entries,
        })
    };
    let groups = [bind(0, world), bind(1, own)];
    (pipeline, groups)
}

/// Light, lamps, and the height of the water.
type Known = ([f32; 4], [u32; 4], f32);
/// What is known of the light after somebody has stood at each of these, one frame after the other. The clusters come
/// in another order each time, as on the card.
fn ground_light(levels: &[(f32, u8)], water: Option<f32>, stands: &[Stand]) -> Option<Vec<Known>> {
    ground_light_with(levels, water, stands, None)
}
/// The same after water has been asked for its waves: `lifts` is its shader, with the list that this is thought to be on.
fn ground_light_with(
    levels: &[(f32, u8)],
    water: Option<f32>,
    stands: &[Stand],
    lifts: Option<(&str, u32)>,
) -> Option<Vec<Known>> {
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).ok()?;
    use wgpu::BufferUsages as B;
    let buffer = |contents: &[u8], usage| {
        device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: None,
            contents,
            usage,
        })
    };
    let [page, lists, seen, copy, falls_on] = zone(&device, levels, water);
    let mut row = HeroRow::new(&Hero::read(POST).unwrap()).unwrap();
    let rows = buffer(bytemuck::bytes_of(&row), B::UNIFORM | B::COPY_DST);
    let kept = buffer(&[0; KEPT], B::STORAGE | B::COPY_SRC);
    let frame = View {
        blend: (160.0, 240.0),
        ..view(Quat::IDENTITY)
    };
    let frame = buffer(bytemuck::bytes_of(&frame.row(8, 8)), B::UNIFORM);
    let found = buffer(&[255; FOUND], B::STORAGE);
    let heave = lifts.map(|(code, _)| {
        let shader = ZoneShader {
            name: "water".into(),
            wgsl: code.into(),
            moves: true,
        };
        let own = [(0, found.clone()), (1, rows.clone())];
        let world = [
            (0, frame.clone()),
            (1, page.clone()),
            (3, seen.clone()),
            (4, copy.clone()),
            (5, buffer(bytemuck::cast_slice(&[morning(); 2]), B::STORAGE)),
            (6, buffer(&[0; 192 * 2], B::STORAGE)),
        ];
        heave_step(&device, &heave_code(&group(&[shader], Alpha::Solid)), &world, &own)
    });
    let parts = [
        (0, frame),
        (1, page),
        (3, lists),
        (4, seen.clone()),
        (5, copy),
        (9, falls_on),
        (6, found),
        (7, kept.clone()),
        (8, rows.clone()),
    ];
    let steps = light_steps(&device, &parts);
    let back = device.create_buffer(&wgpu::BufferDescriptor {
        label: None,
        size: (KEPT * stands.len()) as u64,
        usage: B::MAP_READ | B::COPY_DST,
        mapped_at_creation: false,
    });
    let mut order = squares(levels, water).1;
    for (i, stand) in stands.iter().enumerate() {
        queue.write_buffer(&seen, 0, bytemuck::cast_slice(&order));
        order[8..].reverse();
        row.stand(stand);
        row.waves_from(lifts.map_or(0, |l| l.1 + 1));
        queue.write_buffer(&rows, 0, bytemuck::bytes_of(&row));
        let mut encoder = device.create_command_encoder(&Default::default());
        {
            let mut pass = encoder.begin_compute_pass(&Default::default());
            for (i, (pipeline, group)) in steps.iter().enumerate() {
                if let Some((heave, groups)) = heave.as_ref().filter(|_| i == 1) {
                    pass.set_pipeline(heave);
                    pass.set_bind_group(0, &groups[0], &[]);
                    pass.set_bind_group(1, &groups[1], &[]);
                    pass.dispatch_workgroups(1, 1, 1);
                }
                pass.set_pipeline(pipeline);
                pass.set_bind_group(0, group, &[]);
                pass.dispatch_workgroups(1, 1, 1);
            }
        }
        encoder.copy_buffer_to_buffer(&kept, 0, &back, (i * KEPT) as u64, KEPT as u64);
        queue.submit([encoder.finish()]);
    }
    back.slice(..)
        .map_async(wgpu::MapMode::Read, |r| r.unwrap());
    device.poll(wgpu::PollType::wait_indefinitely()).unwrap();
    let bytes = back.slice(..).get_mapped_range().unwrap().to_vec();
    let kept = bytes.chunks(KEPT).map(|k| {
        let part = |at: usize| &k[at..at + 16];
        (
            bytemuck::pod_read_unaligned(part(0)),
            bytemuck::pod_read_unaligned(part(16)),
            bytemuck::pod_read_unaligned(&k[WATER..WATER + 4]),
        )
    });
    Some(kept.collect())
}

#[test]
fn the_light_of_the_ground_under_the_feet_is_what_counts() {
    // A roof, the ground, and a cellar.
    let levels = [(1.0, 200), (-2.0, 51), (-4.0, 0)];
    let at = |x: f32, y: f32, follow, feet_lit| Stand {
        from_camera: Vec3::new(x, y, 0.0),
        follow,
        feet_lit,
        ..stand(0.0, 1.0).0
    };
    let Some(kept) = ground_light(
        &levels,
        None,
        &[
            at(-5.0, -1.9, 1.0, true),
            at(5.0, -1.9, 0.5, true),
            at(-5.0, -1.9, 0.5, false),
            at(50.0, -1.9, 0.5, true),
            at(-5.0, 1.0, 1.0, true),
            at(50.0, -1.9, 1.0, true),
            at(-5.0, -1.9, 0.5, false),
        ],
    ) else {
        return eprintln!("no graphics card here: nothing checked");
    };
    let close = |i: usize, want: [f32; 4], lamps: [u32; 4]| {
        let (light, l, water) = kept[i];
        assert!(water < -1e5, "no water here");
        let off = light.iter().zip(want).map(|(a, b)| (a - b).abs());
        assert!(
            off.fold(0.0, f32::max) < 0.01,
            "{i}: {light:?}, not {want:?}"
        );
        assert_eq!(l[..3], lamps[..3], "{i}");
    };
    let ground = [2, 0, 71, 0];
    close(0, [0.25, 0.2, 1.0, 1.0], ground);
    // Half of the way to 0.75.
    close(1, [0.5, 0.2, 1.0, 1.0], ground);
    // Only the feet are in the shadow of something solid: the sun stays as it was.
    close(2, [0.5, 0.2, 1.0, 1.0], ground);
    // Nothing is there: all stays as it was.
    close(3, [0.5, 0.2, 1.0, 1.0], ground);
    // On the roof, and only just come here.
    close(4, [0.25, 200.0 / 255.0, 1.0, 1.0], [1, 0, 70, 0]);
    // Come to where nothing is known, and then to where the sky is, but not the sun.
    close(5, [1.0, 1.0, 0.0, 0.0], [0; 4]);
    close(6, [1.0, 0.2, 0.0, 1.0], ground);
}

#[test]
fn where_two_clusters_meet_the_lamps_stay() {
    let here = Stand {
        from_camera: Vec3::new(-5.0, -1.9, 0.0),
        ..stand(0.0, 1.0).0
    };
    let levels = [(-2.0, 51), (-2.0, 51)];
    let Some(kept) = ground_light(&levels, None, &[here; 4]) else {
        return eprintln!("no graphics card here: nothing checked");
    };
    for (_, lamps, _) in kept {
        assert_eq!(lamps[..3], [1, 0, 70]);
    }
}

#[test]
fn a_body_stands_where_it_should_and_lays_its_shadow() {
    let hero = Hero::read(POST).unwrap();
    let mut bones = [[[0.0; 4]; 3]; MOST_BONES];
    Player::new(&hero, 0.0).matrices(&hero, &mut bones);
    let white = [255; 16];
    let size = [160, 120];
    let over = |shows, up: f32, second: f32| {
        let (mut stand, turn) = stand(0.0, shows);
        let level = stand.from_camera.y;
        stand.from_camera.y += up;
        shoot(&Shot {
            zone: morning(),
            hero: &hero,
            file: POST,
            picture: (&white, [2, 2]),
            bones,
            stand,
            size,
            turn,
            levels: &[(level, 255), (level - second, 255)],
            grey: 0.5,
        })
    };
    let shot = |shows, up| over(shows, up, 2.0);
    let Some(there) = shot(1.0, 0.0) else {
        return eprintln!("no graphics card here: nothing checked");
    };
    let grey = there[0];
    let differs = |p: &[[u8; 4]]| p.iter().filter(|p| p[..3] != grey[..3]).count();
    assert!(differs(&there) > 100, "only {} pixels", differs(&there));
    // Something is darker than the ground was: the shadow.
    let dark = there.iter().filter(|p| p[1] + 25 < grey[1]).count();
    assert!(dark > 20, "only {dark} pixels are in the shadow");
    // Of two surfaces close to each other only the upper one gets darker.
    assert!(there == over(1.0, 0.0, 0.02).unwrap(), "darkened twice");
    assert_eq!(differs(&shot(0.0, 0.0).unwrap()), 0, "nothing of it shows");
    // The view turns with the body's place, so the post itself must have moved up.
    let top = |p: &[[u8; 4]]| p.iter().position(|p| p[..3] != grey[..3]).unwrap() / 160;
    assert!(top(&shot(1.0, 0.3).unwrap()) < top(&there));
}

/// Where a tree's live shadow lies on ground that the cook left in the sun, a body's own shadow took that sun away once more, and
/// the ground went black. There it may take what it would take without any sun, and in the sun it lies as ever.
#[test]
fn in_the_shade_of_a_tree_a_body_takes_no_sun_away() {
    let hero = Hero::read(POST).unwrap();
    let mut bones = [[[0.0; 4]; 3]; MOST_BONES];
    Player::new(&hero, 0.0).matrices(&hero, &mut bones);
    let (stand, turn) = stand(0.0, 1.0);
    let shot = |sun: [f32; 4], live| {
        let shot = Shot {
            zone: ZoneRow { sun_col: sun, ..morning() },
            hero: &hero,
            file: POST,
            picture: (&[255; 16], [2, 2]),
            bones,
            stand,
            size: [160, 120],
            turn,
            levels: &[(stand.from_camera.y, 255)],
            grey: 0.5,
        };
        shoot_in(&[&shot], false, live)
    };
    let sun = morning().sun_col;
    let Some(baked) = shot(sun, None) else {
        return eprintln!("no graphics card here: nothing checked");
    };
    let (lit, shaded) = (shot(sun, Some(true)).unwrap(), shot(sun, Some(false)).unwrap());
    let sunless = shot([0.0, 0.0, 0.0, 1.0], None).unwrap();
    let grey = baked[0];
    let dark = |p: &[u8; 4]| p[3] == 255 && p[1] + 25 < grey[1];
    let many = |of: &[[u8; 4]]| of.iter().filter(|p| dark(p)).count();
    assert!(many(&baked) > 20, "no shadow at all");
    let (mut ground, mut worst) = (0, 0);
    for (n, (s, w)) in shaded.iter().zip(&sunless).enumerate().filter(|(_, (s, w))| s[3] == 255 && w[3] == 255) {
        ground += 1;
        worst = worst.max((0..3).map(|k| s[k].abs_diff(w[k])).max().unwrap());
        // What is left is the mean of what a body leaves of the sun and of the sky, by how much there is of each. In the shade it is
        // the sky's alone. So with the cook's light, which is some of the sun, it lies between that and what it is in all of the sun.
        // Right under the feet, where a body keeps off more of the sky than of the sun, more sun makes it lighter.
        if lit[n][3] == 255 && baked[n][3] == 255 {
            for k in 0..3 {
                let (least, most) = (s[k].min(lit[n][k]), s[k].max(lit[n][k]));
                assert!((least.saturating_sub(1)..=most.saturating_add(1)).contains(&baked[n][k]), "{:?} with the cook's light, {s:?} in the shade, {:?} in the sun", baked[n], lit[n]);
            }
        }
    }
    assert!(ground > 1000 && worst <= 1, "{ground} pixels of ground, {worst} darker than without any sun");
    assert!(many(&lit) >= many(&baked) && many(&shaded) < many(&baked), "{} {} {}", many(&lit), many(&shaded), many(&baked));
}

/// How a zone may say that its shade is lit: `ZoneRow::light`. Its own shaders give a part of the sky back, or nothing dims it, or
/// the ground's light comes on top.
const KINDS: [f32; 4] = [0.0, 0.75, 1.0, 2.0];
/// What level ground has of sky and ground, without any sun, and what the sun adds: as its own pixel reckons both.
fn lights(z: &ZoneRow, sky: f32) -> [(f32, f32); 3] {
    let sun = to_sun().y;
    std::array::from_fn(|k| {
        let ambient = match z.light[0] {
            2.0 => z.amb_up[k] * sky + z.amb_down[k] * 0.1 * (0.25 + 0.75 * sky),
            back => z.amb_up[k] * (sky + (1.0 - sky) * back),
        };
        (ambient, z.sun_col[k] * sun)
    })
}

/// In the sun a body's shadow leaves the ground as bright as the shade of a tree beside it, however the zone lights its shade. It
/// was solid black on the sunny patches of a wood: the pass knew nothing of the light that the wood's own shaders give back.
#[test]
fn a_body_s_shadow_is_as_bright_as_the_shade_beside_it() {
    let hero = Hero::read(POST).unwrap();
    let mut bones = [[[0.0; 4]; 3]; MOST_BONES];
    Player::new(&hero, 0.0).matrices(&hero, &mut bones);
    let (stand, turn) = stand(0.0, 1.0);
    for kind in KINDS {
        let zone = ZoneRow { light: [kind, 0.0, 0.0, 0.0], ..morning() };
        let shot = Shot {
            zone,
            hero: &hero,
            file: POST,
            picture: (&[255; 16], [2, 2]),
            bones,
            stand,
            size: [480, 360],
            turn,
            levels: &[(stand.from_camera.y, 51)],
            grey: 0.5,
        };
        let Some(there) = shoot_in(&[&shot], false, Some(true)) else {
            return eprintln!("no graphics card here: nothing checked");
        };
        // The shadow's inside has one colour, and nothing else on the ground has so many pixels but the ground itself.
        let grey = there[0];
        let mut greens = [0u32; 256];
        there.iter().filter(|p| p[3] == 255 && p[1] + 8 < grey[1]).for_each(|p| greens[p[1] as usize] += 1);
        let (green, many) = greens.iter().enumerate().max_by_key(|g| g.1).unwrap();
        assert!(*many > 100, "{kind}: only {many} pixels inside the shadow");
        let inside = there.iter().find(|p| p[3] == 255 && p[1] as usize == green).unwrap();
        let linear = |v: u8| ((f32::from(v) / 255.0 + 0.055) / 1.055).powf(2.4);
        for (k, (ambient, sun)) in lights(&zone, 0.2).into_iter().enumerate() {
            let (is, shade) = (linear(inside[k]) / linear(grey[k]) * (ambient + sun), ambient);
            assert!((is / shade - 1.0).abs() < 0.06, "kind {kind}, colour {k}: {is} in the body's shadow, {shade} in the shade beside it");
        }
    }
}

/// The same for whoever lives in a zone: what its pass multiplies the ground with, right in the middle of a shadow. In the sun, in
/// the shade of a tree, and where the cook's light says half: what is left is the same everywhere, so there is no step between.
#[test]
fn the_shadow_of_whoever_lives_there_is_as_bright_as_the_shade_beside_it() {
    for kind in KINDS {
        let zone = ZoneRow { light: [kind, 0.0, 0.0, 0.0], ..morning() };
        for (casts, share) in [(Some(true), 1.0), (Some(false), 0.0), (None, 0.5)] {
            let Some(left) = left_under_a_body(zone, 51, casts) else {
                return eprintln!("no graphics card here: nothing checked");
            };
            for (k, (ambient, sun)) in lights(&zone, 0.2).into_iter().enumerate() {
                let is = left[k] * (ambient + sun * share);
                assert!((is / ambient - 1.0).abs() < 0.03, "kind {kind}, {share} of the sun, colour {k}: {is} is left, not {ambient}");
            }
        }
    }
}
/// What `fs_living_shade` gives for a point of the ground in the middle of a body's shadow.
fn left_under_a_body(zone_row: ZoneRow, sky: u8, casts: Option<bool>) -> Option<[f32; 4]> {
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).ok()?;
    let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: None,
        source: wgpu::ShaderSource::Wgsl(gpu::bodies::code(gpu::bodies::PLAIN).into()),
    });
    const FACTOR: wgpu::TextureFormat = wgpu::TextureFormat::Rgba32Float;
    let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: None,
        layout: None,
        vertex: wgpu::VertexState { module: &module, entry_point: Some("vs_living_shade"), compilation_options: Default::default(), buffers: &[] },
        fragment: Some(wgpu::FragmentState {
            module: &module,
            entry_point: Some("fs_living_shade"),
            compilation_options: Default::default(),
            targets: &[Some(FACTOR.into())],
        }),
        primitive: Default::default(),
        depth_stencil: None,
        multisample: Default::default(),
        multiview_mask: None,
        cache: None,
    });
    let buffer = |contents: &[u8], usage| device.create_buffer_init(&wgpu::util::BufferInitDescriptor { label: None, contents, usage });
    // The eye looks right at the point, which lies behind the middle of the body as the sun sees it.
    let point = Vec3::new(0.0, -2.0, -4.0);
    let feet = point - Vec3::Y + to_sun() / to_sun().y;
    let view = view(Quat::from_rotation_x(-0.5f32.atan()));
    let mut frame = view.row(8, 8);
    let mut row = zone_row;
    if casts.is_some() {
        lie(&view, &mut frame);
        row.light[1] = 1.0;
    }
    let mut suns = vec![[0f32; 4]; 1 + 8 + gpu::bodies::SUNS * 2];
    suns[1][0] = f32::from_bits(1 << 16);
    suns[9] = feet.extend(1.0).into();
    suns[9 + gpu::bodies::SUNS] = to_sun().extend(1.0).into();
    assert_eq!(size_of_val(&suns[..]), size_of::<gpu::bodies::Casts>());
    // Both triangles of the ground, and the bit of the first body.
    let corner = |n: u32| 8 << 6 | n;
    let falls = [6, 1, 0, 0, corner(0), corner(2), corner(1), 1, corner(1), corner(2), corner(3), 1];
    let [page, _, seen, copy, _] = zone(&device, &[(point.y, sky)], None);
    let (uniform, storage) = (wgpu::BufferUsages::UNIFORM, wgpu::BufferUsages::STORAGE);
    let frame = buffer(bytemuck::bytes_of(&frame), uniform);
    let zones = buffer(bytemuck::cast_slice(&[ZoneRow::default(), row]), storage);
    let suns = buffer(bytemuck::cast_slice(&suns), uniform);
    let falls = buffer(bytemuck::cast_slice(&falls), storage);
    let size = wgpu::Extent3d { width: 1, height: 1, depth_or_array_layers: 1 };
    let texture = |size, format, usage| {
        device.create_texture(&wgpu::TextureDescriptor {
            label: None,
            size,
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
    // It keeps the sun from all of its tile.
    let cover = texture(size, wgpu::TextureFormat::Rgba8Unorm, U::TEXTURE_BINDING | U::COPY_DST);
    let lines = wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(4), rows_per_image: None };
    queue.write_texture(cover.as_image_copy(), &[255; 4], lines, size);
    let cover = cover.create_view(&Default::default());
    let smooth = device.create_sampler(&Default::default());
    let mut encoder = device.create_command_encoder(&Default::default());
    let (strips, past) = sun_picture(&device, &mut encoder, casts);
    let entry = |binding, resource| wgpu::BindGroupEntry { binding, resource };
    let bind = |n: u32, entries: &[wgpu::BindGroupEntry]| {
        device.create_bind_group(&wgpu::BindGroupDescriptor { label: None, layout: &pipeline.get_bind_group_layout(n), entries })
    };
    let ground = bind(0, &[
        entry(0, frame.as_entire_binding()),
        entry(1, page.as_entire_binding()),
        entry(3, seen.as_entire_binding()),
        entry(4, copy.as_entire_binding()),
        entry(5, zones.as_entire_binding()),
        entry(15, wgpu::BindingResource::TextureView(&strips)),
        entry(16, wgpu::BindingResource::Sampler(&past)),
    ]);
    let laid = bind(1, &[
        entry(11, suns.as_entire_binding()),
        entry(12, falls.as_entire_binding()),
        entry(13, wgpu::BindingResource::TextureView(&cover)),
        entry(14, wgpu::BindingResource::Sampler(&smooth)),
    ]);
    let picture = texture(wgpu::Extent3d { width: 8, height: 8, ..size }, FACTOR, U::RENDER_ATTACHMENT | U::COPY_SRC);
    let seen = picture.create_view(&Default::default());
    {
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: &seen,
                depth_slice: None,
                resolve_target: None,
                ops: wgpu::Operations { load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT), store: wgpu::StoreOp::Store },
            })],
            ..Default::default()
        });
        pass.set_pipeline(&pipeline);
        pass.set_bind_group(0, &ground, &[]);
        pass.set_bind_group(1, &laid, &[]);
        pass.draw(0..6, 0..1);
    }
    let back = device.create_buffer(&wgpu::BufferDescriptor {
        label: None,
        size: 256 * 8,
        usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    let layout = wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(256), rows_per_image: None };
    encoder.copy_texture_to_buffer(picture.as_image_copy(), wgpu::TexelCopyBufferInfo { buffer: &back, layout }, picture.size());
    queue.submit([encoder.finish()]);
    back.slice(..).map_async(wgpu::MapMode::Read, |r| r.unwrap());
    device.poll(wgpu::PollType::wait_indefinitely()).unwrap();
    let bytes = back.slice(..).get_mapped_range().unwrap().to_vec();
    let left: [f32; 4] = bytemuck::pod_read_unaligned(&bytes[256 * 4 + 4 * 16..][..16]);
    assert_eq!(left[3], 1.0, "nothing is drawn there");
    Some(left)
}

/// Past the border of a zone whose haze lies on all that stands there, a body has the colour of the sky behind it and its
/// look, and no shadow of it is left on the ground.
#[test]
fn past_the_border_of_a_hazy_zone_a_body_is_sky_and_has_no_shadow() {
    let lit = Hero::read(POST).unwrap();
    let mut spirit = lit.clone();
    spirit.paints.iter_mut().for_each(|p| p.spirit = 1);
    let mut bones = [[[0.0; 4]; 3]; MOST_BONES];
    Player::new(&lit, 0.0).matrices(&lit, &mut bones);
    let (stand, turn) = stand(0.0, 1.0);
    let shot = |hero, haze| {
        let shot = Shot {
            // Haze and sky have their exposure already, and must not get this one too.
            zone: ZoneRow {
                sun_col: [3.0, 2.8, 2.4, 1.5],
                ..morning()
            },
            hero,
            file: POST,
            picture: (&[255; 16], [2, 2]),
            bones,
            stand,
            size: [160, 120],
            turn,
            levels: &[(stand.from_camera.y, 255)],
            grey: 0.5,
        };
        shoot_from(&[&shot], haze)
    };
    let Some(clear) = shot(&lit, false) else {
        return eprintln!("no graphics card here: nothing checked");
    };
    let hazy = shot(&lit, true).unwrap();
    let grey = clear[0];
    let near = |a: &[u8; 4], b: [u8; 3]| a.iter().zip(b).all(|(a, b)| a.abs_diff(b) <= 1);
    let [r, g, b, _] = SKY;
    let has = |p: &[u8; 4], look: f32| p[3].abs_diff((look * 255.0).round() as u8) <= 1;
    let own = morning().sky_ground[3];
    let mut body = 0;
    for (c, h) in clear.iter().zip(&hazy) {
        if has(c, own) {
            body += 1;
            assert!(near(h, [r, g, b]) && has(h, SKY_LOOK), "{h:?} where the body is");
        } else if c[3] == 255 {
            assert!(near(h, [grey[0], grey[1], grey[2]]), "{h:?} on the ground");
        }
    }
    assert!(body > 100, "only {body} pixels");
    let dark = |p: &[[u8; 4]]| p.iter().filter(|p| p[3] == 255 && p[1] + 25 < grey[1]).count();
    assert!(dark(&clear) > 20, "no shadow without the haze either");
    // One sees the sky through a spirit, and it adds nothing to that.
    let spirit = shot(&spirit, true).unwrap();
    let between = |p: &[u8; 4]| (0..3).all(|k| p[k] + 1 >= grey[k].min(SKY[k]) && p[k] <= grey[k].max(SKY[k]) + 1);
    assert!(spirit.iter().all(between), "a spirit still shines");
}

/// The ground in view ends where no light gets to, and a pixel on that edge must not take what lies beyond for light
/// below zero: glowing dots stood along the edges of a house when somebody got off a mount.
#[test]
fn outside_the_shadow_nothing_changes_at_the_edge_of_a_surface_either() {
    let hero = Hero::read(POST).unwrap();
    let mut bones = [[[0.0; 4]; 3]; MOST_BONES];
    Player::new(&hero, 0.0).matrices(&hero, &mut bones);
    // Towards the side of the square where the baked sun is 0, a little askew. The body stands behind the camera, and
    // its shadow ends there too. It is so near the middle that `find` lists both triangles: the one at that side counts.
    let turn = Quat::from_rotation_y(1.4) * Quat::from_rotation_x(-0.25);
    let (mut stand, _) = stand(0.0, 1.0);
    stand.from_camera = Vec3::new(3.0, -2.5, 1.0);
    let shot = shoot(&Shot {
        zone: morning(),
        hero: &hero,
        file: POST,
        picture: (&[255; 16], [2, 2]),
        bones,
        stand,
        size: [160, 120],
        turn,
        levels: &[(stand.from_camera.y, 0)],
        grey: 0.5,
    });
    let Some(there) = shot else {
        return eprintln!("no graphics card here: nothing checked");
    };
    let off = |p: &&[u8; 4]| p[1].abs_diff(there[0][1]) > 2;
    let off = there.iter().filter(off).count();
    assert_eq!(off, 0, "pixels that changed though no shadow falls on them");
}

#[test]
fn an_outline_shows_one_side_and_lays_no_shadow() {
    let hero = Hero::read(POST).unwrap();
    let mut bones = [[[0.0; 4]; 3]; MOST_BONES];
    Player::new(&hero, 0.0).matrices(&hero, &mut bones);
    let (stand, turn) = stand(0.0, 1.0);
    let shot = |file: &[u8]| {
        shoot(&Shot {
            zone: morning(),
            hero: &hero,
            file,
            picture: (&[255; 16], [2, 2]),
            bones,
            stand,
            size: [160, 120],
            turn,
            levels: &[(stand.from_camera.y, 255)],
            grey: 0.5,
        })
    };
    let Some(plain) = shot(POST) else {
        return eprintln!("no graphics card here: nothing checked");
    };
    let mut marked = POST.to_vec();
    for corner in marked[hero.corners.clone()].chunks_mut(hero::VERTEX) {
        corner[27] = 255;
    }
    let mut turned = marked.clone();
    for t in turned[hero.indexes.clone()].chunks_mut(6) {
        t.swap(2, 4);
        t.swap(3, 5);
    }
    let grey = plain[0];
    let dark = |p: &[[u8; 4]]| p.iter().filter(|p| p[1] + 25 < grey[1]).count();
    let differs = |a: &[[u8; 4]], b: &[[u8; 4]]| a.iter().zip(b).filter(|(a, b)| a != b).count();
    let empty = vec![grey; plain.len()];
    let (marked, turned) = (shot(&marked).unwrap(), shot(&turned).unwrap());
    assert!(differs(&marked, &empty) > 100, "its front is gone");
    assert!(dark(&marked) < dark(&plain), "it still lays a shadow");
    assert!(differs(&marked, &turned) > 100, "its back shows");
}

#[test]
fn one_sees_through_a_spirit_and_once_only() {
    let mut hero = Hero::read(POST).unwrap();
    hero.paints.iter_mut().for_each(|p| p.spirit = 1);
    let mut bones = [[[0.0; 4]; 3]; MOST_BONES];
    Player::new(&hero, 0.0).matrices(&hero, &mut bones);
    let over = |grey, shows| {
        let (stand, turn) = stand(0.0, shows);
        shoot(&Shot {
            zone: morning(),
            hero: &hero,
            file: POST,
            picture: (&[255; 16], [2, 2]),
            bones,
            stand,
            size: [160, 120],
            turn,
            levels: &[(stand.from_camera.y - 50.0, 255)],
            grey,
        })
    };
    let Some(dark) = over(0.0, 1.0) else {
        return eprintln!("no graphics card here: nothing checked");
    };
    let (bright, half) = (over(0.5, 1.0).unwrap(), over(0.0, 0.5).unwrap());
    let nothing = bright[0];
    let inside = |i: &usize| dark[*i][..3].iter().any(|v| *v > 20);
    let body: Vec<usize> = (0..dark.len()).filter(inside).collect();
    assert!(body.len() > 100, "only {} pixels", body.len());
    let through = body.iter().filter(|&&i| bright[i][1] > dark[i][1]);
    assert!(through.count() * 10 > body.len() * 9);
    // It gives light in the dark, hides some of what is bright, and can fade.
    let least = |p: &[[u8; 4]]| body.iter().map(|&i| p[i][0]).min().unwrap();
    assert!(least(&bright) < nothing[0]);
    let sum = |p: &[[u8; 4]]| body.iter().map(|&i| u32::from(p[i][2])).sum::<u32>();
    assert!(sum(&half) < sum(&dark));
}

#[test]
fn one_body_fades_into_another() {
    let lit = Hero::read(POST).unwrap();
    let mut spirit = lit.clone();
    spirit.paints.iter_mut().for_each(|p| p.spirit = 1);
    let mut bones = [[[0.0; 4]; 3]; MOST_BONES];
    Player::new(&lit, 0.0).matrices(&lit, &mut bones);
    let shot = |hero, part| {
        let (mut stand, turn) = stand(0.0, 1.0);
        stand.part = part;
        Shot {
            zone: morning(),
            hero,
            file: POST,
            picture: (&[255; 16], [2, 2]),
            bones,
            stand,
            size: [160, 120],
            turn,
            levels: &[(-52.0, 255)],
            grey: 0.0,
        }
    };
    let Some(alone) = shoot(&shot(&lit, Part::ALL)) else {
        return eprintln!("no graphics card here: nothing checked");
    };
    let light = shoot(&shot(&spirit, Part::ALL)).unwrap();
    let up_to = |to, colours, light| Part {
        to,
        colours,
        light,
        ..Part::ALL
    };
    let above = |from| Part { from, ..Part::ALL };
    let covers = |p: &[[u8; 4]]| p.iter().filter(|p| p[..3] != [0; 3]).count();
    let there = covers(&alone);
    // Nothing of a body that hasn't come yet, or that is gone.
    assert_eq!(
        covers(&shoot(&shot(&lit, up_to(-1.0, 9.0, 0.0))).unwrap()),
        0
    );
    assert_eq!(covers(&shoot(&shot(&spirit, above(9.0))).unwrap()), 0);
    // Wherever the edge is, both together leave no hole, and above it nothing has changed.
    for cut in [0.3, 0.6, 0.9, 1.2] {
        let (low, high) = (shot(&lit, up_to(cut, -9.0, 0.0)), shot(&spirit, above(cut)));
        let both = shoot_all(&[&low, &high]).unwrap();
        assert!(
            covers(&both) >= there,
            "{cut}: {} of {there}",
            covers(&both)
        );
        let one = covers(&shoot(&low).unwrap());
        assert!(one > 0 && one < there, "{cut}: {one} of {there}");
        let top = light.iter().position(|p| p[..3] != [0; 3]).unwrap();
        assert_eq!(both[top], light[top], "{cut}");
    }
    // Light that rises over all of it hides its colours, and so does light everywhere.
    let all = shoot(&shot(&lit, up_to(Part::FAR, -9.0, 0.0))).unwrap();
    assert!(all == shoot(&shot(&lit, up_to(Part::FAR, 9.0, 1.0))).unwrap());
    let blue = |p: &[[u8; 4]]| p.iter().map(|p| u32::from(p[2])).sum::<u32>();
    assert!(blue(&all) > blue(&alone));
}

/// One body turns into another, 14 times 420 x 640 by day and then by night: HERO_CHANGE=<folder>, which holds
/// `spirit.wshero`, `rook.wshero` and their pictures as raw pixels, and gets `change.rgba`.
#[test]
fn change() {
    let Ok(dir) = std::env::var("HERO_CHANGE") else {
        return;
    };
    let read = |name: &str| std::fs::read(format!("{dir}/{name}")).unwrap();
    let files =
        ["spirit", "rook"].map(|n| (read(&format!("{n}.wshero")), read(&format!("{n}.rgba"))));
    let parts = String::from_utf8(read("parts.txt")).unwrap();
    let heroes = files.each_ref().map(|(file, _)| Hero::read(file).unwrap());
    let mut out = Vec::new();
    for (zone, grey) in [(morning(), 0.35), (night(), 0.01)] {
        let yaw = 1.9;
        let velocity = Quat::from_rotation_y(yaw) * Vec3::Z * 6.0;
        let mut players = heroes.each_ref().map(|h| Player::new(h, yaw));
        for (n, line) in parts.lines().enumerate() {
            let v: Vec<f32> = line.split(' ').map(|v| v.parse().unwrap()).collect();
            for _ in 0..if n == 0 { 80 } else { 2 } {
                let motion = Motion {
                    velocity,
                    on_ground: true,
                    ..Default::default()
                };
                for (p, h) in players.iter_mut().zip(&heroes) {
                    p.go(h, motion, 1.0 / 60.0);
                }
            }
            let shots: Vec<Shot> = (0..2)
                .filter(|i| v[i * 5] < 2.2 && v[i * 5 + 1] > -0.4)
                .map(|i| {
                    let mut bones = [[[0.0; 4]; 3]; MOST_BONES];
                    players[i].matrices(&heroes[i], &mut bones);
                    let (mut stand, turn) = stand(players[i].yaw(), 1.0);
                    let v = &v[i * 5..];
                    stand.part = Part {
                        from: v[0],
                        to: v[1],
                        colours: v[2],
                        light: v[3],
                        shade: v[4],
                        ..Part::ALL
                    };
                    Shot {
                        zone,
                        hero: &heroes[i],
                        file: &files[i].0,
                        picture: (&files[i].1, heroes[i].picture_size.map(u32::from)),
                        bones,
                        stand,
                        size: [420, 640],
                        turn,
                        levels: &[(-2.55, 255)],
                        grey,
                    }
                })
                .collect();
            out.extend(shoot_all(&shots.iter().collect::<Vec<_>>()).unwrap());
        }
    }
    std::fs::write(format!("{dir}/change.rgba"), out.as_flattened()).unwrap();
}

#[test]
fn look() {
    let Ok(dir) = std::env::var("HERO_LOOK") else {
        return;
    };
    let file = std::fs::read(format!("{dir}.wshero")).unwrap();
    let pixels = std::fs::read(format!("{dir}.rgba")).unwrap();
    let hero = Hero::read(&file).unwrap();
    let mut out = Vec::new();
    use std::f32::consts::PI;
    for (zone, yaw, speed, grey) in [
        (morning(), PI, 0.0, 0.3),
        (morning(), 3.6, 5.0, 0.3),
        (morning(), 0.5, 10.0, 0.3),
        (night(), PI, 0.0, 0.01),
        (night(), 0.5, 5.0, 0.01),
    ] {
        let mut p = Player::new(&hero, yaw);
        let velocity = Quat::from_rotation_y(yaw) * Vec3::Z * speed;
        for _ in 0..70 {
            p.go(
                &hero,
                Motion {
                    velocity,
                    on_ground: true,
                    ..Default::default()
                },
                1.0 / 60.0,
            );
        }
        let mut bones = [[[0.0; 4]; 3]; MOST_BONES];
        p.matrices(&hero, &mut bones);
        let (stand, turn) = stand(p.yaw(), 1.0);
        let shot = Shot {
            zone,
            hero: &hero,
            file: &file,
            picture: (&pixels, hero.picture_size.map(u32::from)),
            bones,
            stand,
            size: [700, 700],
            turn,
            levels: &[(stand.from_camera.y, 255)],
            grey,
        };
        out.extend(shoot(&shot).unwrap());
    }
    std::fs::write(format!("{dir}-look.rgba"), out.as_flattened()).unwrap();
}

#[test]
fn the_water_round_the_body_is_found() {
    // Feet at the bottom, at height 1 in the cell, 2 m below the camera.
    let at = |x: f32| Stand {
        from_camera: Vec3::new(x, -2.0, 0.0),
        ..stand(0.0, 1.0).0
    };
    let find = |water, x| Some(ground_light(&[(-2.0, 255)], Some(water), &[at(x)])?[0].2);
    let Some(wades) = find(-1.2, 1.0) else {
        return eprintln!("no graphics card here: nothing checked");
    };
    assert!((wades - 1.8).abs() < 0.01, "{wades}");
    // Below the feet, far above them, and beside its edge.
    for (water, x) in [(-2.3, 1.0), (1.5, 1.0), (-1.2, 30.0)] {
        assert!(find(water, x).unwrap() < -1e5, "{water} {x}");
    }
    // A board hovers over it, and comes up if it is under it.
    let board = |water| {
        let s = Stand {
            board: DIPS,
            ..at(1.0)
        };
        ground_light(&[(-14.5, 255)], Some(water), &[s]).unwrap()[0].2
    };
    for water in [-2.3, -8.0, -13.5, -1.2] {
        let high = board(water);
        assert!((high - 3.0 - water).abs() < 0.01, "{high} for {water}");
    }
    assert!(board(-14.3) < -1e5, "too far below");
}

/// Water that its zone's own shader lifts: by half a metre at the middle, and by 0.1 m more for each metre to the east.
const LIFTS: &str = "fn move_water(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f { return vec3f(0.0, 0.5 + 0.1 * v.pos.x, 0.0); }
fn surface_water(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { return Surface(vec3f(0.1), 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 0.0); }";

/// Waves of 1.4 m from top to bottom, by the clock alone.
const ROLLS: &str = "fn move_water(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f { return vec3f(0.0, -0.7, 0.0); }
fn surface_water(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { return Surface(vec3f(0.1), 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 0.0); }";

#[test]
fn whoever_the_waves_took_down_or_up_still_finds_the_water() {
    // Somebody who swims has the still water 1.4 m over their feet, and somebody in a boat 5 cm below.
    for (still, board, lifted) in [(1.4, 0.0, -0.7), (1.4, 0.0, 1.35), (-0.05, -DIPS, -0.7), (-0.05, -DIPS, 0.7)] {
        let at = Stand {
            from_camera: Vec3::new(1.0, -2.0 + lifted, 0.0),
            feet: Vec3::new(3.0, 1.0 + lifted, -7.0),
            board,
            lifted,
            ..stand(0.0, 1.0).0
        };
        // No ground is in reach, as over the deep sea.
        let ask = |lifts| ground_light_with(&[], Some(still - 2.0), &[at], lifts);
        let Some(calm) = ask(None) else {
            return eprintln!("no graphics card here: nothing checked");
        };
        assert!((calm[0].2 - 1.0 - still).abs() < 0.01, "{still} {lifted}: {}", calm[0].2);
        let drawn = ask(Some((ROLLS, LIST))).unwrap()[0].2;
        assert!((drawn - 1.0 - still + 0.7).abs() < 0.01, "{still} {lifted}: {drawn}");
    }
}

#[test]
fn water_is_as_high_as_its_own_shader_draws_it() {
    let at = |x: f32, board: f32| Stand {
        from_camera: Vec3::new(x, -2.0, 0.0),
        board,
        ..stand(0.0, 1.0).0
    };
    for (x, board) in [(1.0, 0.0), (-3.0, 0.0), (4.0, DIPS)] {
        let ask = |lifts| ground_light_with(&[(-2.0, 255)], Some(-1.2), &[at(x, board)], lifts);
        let Some(all) = ask(Some((LIFTS, LIST))) else {
            return eprintln!("no graphics card here: nothing checked");
        };
        // The feet are at 1 in the cell, 2 m below the camera.
        let (high, drawn) = (all[0].2, 3.0 - 1.2 + 0.5 + 0.1 * x);
        assert!((high - drawn).abs() < 0.01, "at {x}: {high}, and it is drawn at {drawn}");
        // Until its shader is here, and where the water is on another list by now, the calm height does.
        for other in [None, Some((LIFTS, LIST + 1))] {
            let calm = ask(other).unwrap()[0].2;
            assert!((calm - 1.8).abs() < 0.01, "at {x}: {calm}");
        }
    }
}
