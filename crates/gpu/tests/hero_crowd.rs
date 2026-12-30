//! Draws a crowd with the real shaders on this machine's own card. Without one the test says so and passes.
//!
//! For a picture: `CROWD_LOOK=<folder> cargo test -p gpu --test hero_crowd look`. The folder holds `rook.wshero`,
//! `spirit.wshero` and their pictures as raw pixels, and gets `crowd-day.rgba` and `crowd-night.rgba`, 1600 x 900.

use bytemuck::Zeroable;
use glam::{Quat, Vec3};
use gpu::crowd::{
    self, ASKED, Asks, Crowd, CrowdKind, FOUND, KEPT, LEVELS, ROWS, Share, Stands, bytes_of_bones,
    level_of,
};
use gpu::hero::{CORNER, HeroLight, Part, is_spirit};
use gpu::rows::{CELL_METRES, LampRow, SkyView, View, ZoneRow};
use hero::{Hero, Library, MOST_BONES, Motion, Player, Ride, Steps, Walker};
use wgpu::util::DeviceExt as _;

const POST: &[u8] = include_bytes!("../../hero/tests/post.wshero");
const LIGHT: wgpu::TextureFormat = wgpu::TextureFormat::Rgba8UnormSrgb;
const DEPTH: wgpu::TextureFormat = wgpu::TextureFormat::Depth32Float;
const SAMPLES: u32 = 4;
const DT: f32 = 1.0 / 60.0;
/// Mounts that somebody can be seen on.
const KINDS: usize = 8;

fn morning() -> ZoneRow {
    ZoneRow {
        sun_dir: Vec3::new(0.5, 0.65, 0.45).normalize().extend(0.0).into(),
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

/// All of one kind, with the file it comes from.
struct Group<'a> {
    hero: &'a Hero,
    file: &'a [u8],
    picture: (&'a [u8], [u32; 2]),
    crowd: &'a Crowd,
}
struct Scene {
    zone: ZoneRow,
    size: [u32; 2],
    turn: Quat,
    ground: f32,
    grey: f64,
    /// Seen from another zone, as in `from_a_haze`.
    haze: bool,
}

/// The picture, and the milliseconds that the card took for the bones and for drawing.
fn shoot(scene: &Scene, groups: &[Group]) -> Option<(Vec<[u8; 4]>, [f32; 2])> {
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let clock = wgpu::Features::TIMESTAMP_QUERY;
    let (device, queue) = pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor {
        required_features: adapter.features() & clock,
        ..Default::default()
    }))
    .ok()?;
    let module = |code: String| {
        device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: None,
            source: wgpu::ShaderSource::Wgsl(code.into()),
        })
    };
    let (steps, draws) = (module(crowd::steps_code()), module(crowd::code()));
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
    use wgpu::BlendFactor::{One, OneMinusSrcAlpha, Src, Zero};
    use wgpu::CompareFunction::{Equal, Greater};
    let pipeline = |[vertex, entry]: [&str; 2], mix, writes, compare| {
        let blend = |(src_factor, dst_factor)| wgpu::BlendState {
            color: wgpu::BlendComponent {
                src_factor,
                dst_factor,
                operation: wgpu::BlendOperation::Add,
            },
            alpha: wgpu::BlendComponent::OVER,
        };
        device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some(entry),
            layout: None,
            vertex: wgpu::VertexState {
                module: &draws,
                entry_point: Some(vertex),
                compilation_options: Default::default(),
                buffers: if vertex == "vs_crowd_spot" {
                    &[]
                } else {
                    &corners
                },
            },
            fragment: Some(wgpu::FragmentState {
                module: &draws,
                entry_point: Some(entry),
                compilation_options: Default::default(),
                targets: &[Some(wgpu::ColorTargetState {
                    format: LIGHT,
                    blend: Option::map(mix, blend),
                    write_mask: if entry.ends_with("_depth") {
                        wgpu::ColorWrites::empty()
                    } else {
                        wgpu::ColorWrites::ALL
                    },
                })],
            }),
            primitive: Default::default(),
            depth_stencil: Some(wgpu::DepthStencilState {
                format: DEPTH,
                depth_write_enabled: Some(writes),
                depth_compare: Some(compare),
                stencil: Default::default(),
                bias: Default::default(),
            }),
            multisample: wgpu::MultisampleState {
                count: SAMPLES,
                ..Default::default()
            },
            multiview_mask: None,
            cache: None,
        })
    };
    let solid = pipeline(["vs_crowd", "fs_crowd"], None, true, Greater);
    let depth = pipeline(
        ["vs_crowd_spirit", "fs_crowd_spirit_depth"],
        None,
        true,
        Greater,
    );
    let over = Some((One, OneMinusSrcAlpha));
    let light = pipeline(["vs_crowd_spirit", "fs_crowd_spirit"], over, false, Equal);
    let spot = pipeline(
        ["vs_crowd_spot", "fs_crowd_spot"],
        Some((Zero, Src)),
        false,
        Greater,
    );
    let bones = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
        label: None,
        layout: None,
        module: &steps,
        entry_point: Some("crowd_bones"),
        compilation_options: Default::default(),
        cache: None,
    });

    let buffer = |contents: &[u8], usage| {
        let mut whole = contents.to_vec();
        whole.resize(contents.len().next_multiple_of(16).max(256), 0);
        device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: None,
            contents: &whole,
            usage,
        })
    };
    let (uniform, storage) = (wgpu::BufferUsages::UNIFORM, wgpu::BufferUsages::STORAGE);
    let view = view(scene.turn);
    let (view, first) = match scene.haze {
        true => (from_a_haze(view), hazy()),
        false => (view, ZoneRow::default()),
    };
    let row = view.row(scene.size[0], scene.size[1]);
    let frame = buffer(bytemuck::bytes_of(&row), uniform);
    let zones = buffer(
        bytemuck::cast_slice(&[first, scene.zone]),
        storage,
    );
    let (live, lamps) = (
        buffer(&[0; 16], storage),
        buffer(bytemuck::bytes_of(&LampRow::zeroed()), storage),
    );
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
    let shown = texture(scene.size, LIGHT, U::RENDER_ATTACHMENT | U::COPY_SRC, 1);
    let many = texture(scene.size, LIGHT, U::RENDER_ATTACHMENT, SAMPLES);
    let far = texture(scene.size, DEPTH, U::RENDER_ATTACHMENT, SAMPLES);
    let smooth = device.create_sampler(&wgpu::SamplerDescriptor {
        mag_filter: wgpu::FilterMode::Linear,
        min_filter: wgpu::FilterMode::Linear,
        ..Default::default()
    });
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
    let clock = device.features().contains(clock).then(|| {
        device.create_query_set(&wgpu::QuerySetDescriptor {
            label: None,
            ty: wgpu::QueryType::Timestamp,
            count: 4,
        })
    });
    let bind = |layout: wgpu::BindGroupLayout, parts: &[(u32, wgpu::BindingResource)]| {
        let entries: Vec<_> = parts
            .iter()
            .map(|(binding, resource)| wgpu::BindGroupEntry {
                binding: *binding,
                resource: resource.clone(),
            })
            .collect();
        device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: None,
            layout: &layout,
            entries: &entries,
        })
    };

    let mut encoder = device.create_command_encoder(&Default::default());
    type Draw<'a> = Box<dyn Fn(&mut wgpu::RenderPass, bool) + 'a>;
    let mut all: Vec<Draw> = Vec::new();
    let mut works = Vec::new();
    for g in groups {
        let library = Library::new(g.hero, KINDS);
        let mut moments = Vec::new();
        library.fill(g.hero, 0..library.len(), &mut moments);
        let kind = buffer(bytemuck::bytes_of(&CrowdKind::new(g.hero)), uniform);
        let rows = buffer(bytemuck::cast_slice(g.crowd.rows()), storage);
        let moments = buffer(bytemuck::cast_slice(&moments), storage);
        let out = buffer(&vec![0; bytes_of_bones(g.hero) * ROWS], storage);
        // Everywhere the same ground, in full light.
        let there = HeroLight {
            light: [1.0; 4],
            water: [scene.ground, 0.0, 0.0, 1.0],
            ..HeroLight::zeroed()
        };
        let kept = buffer(bytemuck::cast_slice(&vec![there; crowd::LIGHTS]), storage);
        let mut order = Vec::new();
        let lists = g.crowd.order(&mut order);
        let order = buffer(bytemuck::cast_slice(&order), storage);
        let corners = buffer(&g.file[g.hero.corners.clone()], wgpu::BufferUsages::VERTEX);
        let indexes = buffer(&g.file[g.hero.indexes.clone()], wgpu::BufferUsages::INDEX);
        let picture = texture(g.picture.1, LIGHT, U::TEXTURE_BINDING | U::COPY_DST, 1);
        let [width, height] = g.picture.1;
        queue.write_texture(
            picture.as_image_copy(),
            g.picture.0,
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
        let picture = picture.create_view(&Default::default());
        works.push((
            bind(
                bones.get_bind_group_layout(1),
                &[
                    (0, kind.as_entire_binding()),
                    (1, rows.as_entire_binding()),
                    (2, moments.as_entire_binding()),
                    (3, out.as_entire_binding()),
                ],
            ),
            g.crowd.rows().len() as u32,
        ));
        // Each pipeline has only what it reads.
        let groups =
            |p: &wgpu::RenderPipeline, reads: [&[u32]; 3]| -> Vec<(u32, wgpu::BindGroup)> {
                (0..)
                    .zip(reads)
                    .filter(|(_, r)| !r.is_empty())
                    .map(|(n, r)| {
                        let parts: Vec<_> = r
                            .iter()
                            .map(|&b| {
                                let what = match (n, b) {
                                    (0, 0) => frame.as_entire_binding(),
                                    (0, 5) => zones.as_entire_binding(),
                                    (0, 7) => live.as_entire_binding(),
                                    (0, 10) => wgpu::BindingResource::Sampler(&smooth),
                                    (0, 12) => wgpu::BindingResource::TextureView(&sky),
                                    (0, 14) => lamps.as_entire_binding(),
                                    (1, 0) => kind.as_entire_binding(),
                                    (1, 1) => rows.as_entire_binding(),
                                    (1, 2) => out.as_entire_binding(),
                                    (1, 3) => kept.as_entire_binding(),
                                    (1, 4) => order.as_entire_binding(),
                                    (2, 0) => wgpu::BindingResource::TextureView(&picture),
                                    (2, 1) => wgpu::BindingResource::Sampler(&smooth),
                                    _ => panic!("{n} {b}"),
                                };
                                (b, what)
                            })
                            .collect();
                        (n, bind(p.get_bind_group_layout(n), &parts))
                    })
                    .collect()
            };
        const BODY: &[u32] = &[0, 1, 2, 3, 4];
        let spirit = is_spirit(g.hero);
        // What draws which lists, and whether that comes after the sky.
        let mut parts = vec![(
            &spot,
            groups(&spot, [&[0, 5, 10, 12], &[0, 1, 3, 4], &[]]),
            None,
            false,
        )];
        let lit = || groups(&solid, [&[0, 5, 7, 10, 12, 14], BODY, &[0, 1]]);
        parts.push((&solid, lit(), Some(true), false));
        if spirit {
            let reads: [&[u32]; 3] = [&[0, 5], &[0, 1, 2, 4], &[0, 1]];
            parts.push((&depth, groups(&depth, reads), Some(false), true));
            parts.push((
                &light,
                groups(&light, [&[0, 5, 10, 12], BODY, &[0, 1]]),
                Some(false),
                true,
            ));
        } else {
            parts.push((&solid, lit(), Some(false), false));
        }
        all.push(Box::new(move |pass, after| {
            pass.set_vertex_buffer(0, corners.slice(..));
            pass.set_index_buffer(indexes.slice(..), wgpu::IndexFormat::Uint16);
            for (pipeline, groups, board, late) in &parts {
                if *late != after {
                    continue;
                }
                pass.set_pipeline(pipeline);
                groups
                    .iter()
                    .for_each(|(n, g)| pass.set_bind_group(*n, g, &[]));
                for (list, who) in lists.iter().enumerate().filter(|(_, r)| !r.is_empty()) {
                    match (level_of(list), board) {
                        (None, None) => pass.draw(0..6, who.clone()),
                        (Some((own, level)), Some(board)) if own == *board => {
                            let level = g.hero.nth_level(own, level).unwrap();
                            pass.draw_indexed(level.indexes.clone(), 0, who.clone());
                        }
                        _ => {}
                    }
                }
            }
        }));
    }
    {
        let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
            label: None,
            timestamp_writes: clock.as_ref().map(|q| wgpu::ComputePassTimestampWrites {
                query_set: q,
                beginning_of_pass_write_index: Some(0),
                end_of_pass_write_index: Some(1),
            }),
        });
        pass.set_pipeline(&bones);
        for (group, many) in &works {
            pass.set_bind_group(1, group, &[]);
            pass.dispatch_workgroups(*many, 1, 1);
        }
    }
    {
        let [shown, many, far] = [&shown, &many, &far].map(|t| t.create_view(&Default::default()));
        let g = scene.grey;
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: &many,
                depth_slice: None,
                resolve_target: Some(&shown),
                ops: wgpu::Operations {
                    load: wgpu::LoadOp::Clear(wgpu::Color {
                        r: g,
                        g,
                        b: g,
                        a: 1.0,
                    }),
                    store: wgpu::StoreOp::Store,
                },
            })],
            depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                view: &far,
                depth_ops: Some(wgpu::Operations {
                    load: wgpu::LoadOp::Clear(0.0),
                    store: wgpu::StoreOp::Store,
                }),
                stencil_ops: None,
            }),
            timestamp_writes: clock.as_ref().map(|q| wgpu::RenderPassTimestampWrites {
                query_set: q,
                beginning_of_pass_write_index: Some(2),
                end_of_pass_write_index: Some(3),
            }),
            ..Default::default()
        });
        for after in [false, true] {
            all.iter().for_each(|draw| draw(&mut pass, after));
        }
    }
    let usage = wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST;
    let wide = (scene.size[0] * 4).next_multiple_of(256);
    let empty = |size, usage| {
        device.create_buffer(&wgpu::BufferDescriptor {
            label: None,
            size,
            usage,
            mapped_at_creation: false,
        })
    };
    let back = empty(u64::from(wide * scene.size[1]), usage);
    encoder.copy_texture_to_buffer(
        shown.as_image_copy(),
        wgpu::TexelCopyBufferInfo {
            buffer: &back,
            layout: wgpu::TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(wide),
                rows_per_image: None,
            },
        },
        shown.size(),
    );
    let times = clock.as_ref().map(|q| {
        let (all, read) = (
            empty(
                32,
                wgpu::BufferUsages::QUERY_RESOLVE | wgpu::BufferUsages::COPY_SRC,
            ),
            empty(32, usage),
        );
        encoder.resolve_query_set(q, 0..4, &all, 0);
        encoder.copy_buffer_to_buffer(&all, 0, &read, 0, 32);
        read
    });
    queue.submit([encoder.finish()]);
    let bytes = |b: &wgpu::Buffer| {
        b.slice(..).map_async(wgpu::MapMode::Read, |r| r.unwrap());
        device.poll(wgpu::PollType::wait_indefinitely()).unwrap();
        b.slice(..).get_mapped_range().unwrap().to_vec()
    };
    let pixels = bytes(&back);
    let rows = pixels.chunks(wide as usize);
    let pixels = rows.flat_map(|r| r[..scene.size[0] as usize * 4].as_chunks::<4>().0.to_vec());
    let took = times.map_or([0.0; 2], |t| {
        let t: Vec<u64> = bytemuck::pod_collect_to_vec(&bytes(&t));
        let ms = |a: u64, b: u64| b.saturating_sub(a) as f32 * queue.get_timestamp_period() / 1e6;
        [ms(t[0], t[1]), ms(t[2], t[3])]
    });
    Some((pixels.collect(), took))
}

/// Somebody who has gone on for so many frames.
fn walked(hero: &Hero, library: &Library, motion: Motion, frames: u32, ahead: f32) -> Walker {
    let mut w = Walker::new(
        Steps::new(hero, motion.velocity.x.atan2(motion.velocity.z))
            .ahead(ahead * 9.0, ahead * 4.0),
    );
    for _ in 0..frames {
        w.go(hero, library, motion, DT);
    }
    w
}
fn stands<'a>(w: &'a Walker, at: Vec3, part: Part) -> Stands<'a> {
    Stands {
        feet: at,
        from_camera: at,
        yaw: w.steps.yaw(),
        space: 1,
        part,
        turn: w.turn(),
        board: w.steps.rides().then(|| w.board()),
        moments: w.mix().list(),
    }
}

/// Where a body's corners are in a picture, worked out here: the least and the most of x and y.
fn seen(hero: &Hero, bones: &[hero::Matrix], yaw: f32, at: Vec3, size: [u32; 2]) -> [f32; 4] {
    let row = view(Quat::IDENTITY).row(size[0], size[1]);
    let camera = glam::Mat4::from_cols_array_2d(&row.view_proj);
    let mut out = [f32::MAX, f32::MAX, f32::MIN, f32::MIN];
    let corners = POST[hero.corners.clone()].as_chunks::<{ hero::VERTEX }>().0;
    for c in corners {
        let n = |i: usize| u16::from_le_bytes([c[i * 2], c[i * 2 + 1]]) as f32 / 65535.0;
        let rest = hero.low + Vec3::new(n(0), n(1), n(2)) * hero.size;
        let mut p = Vec3::ZERO;
        for k in 0..4 {
            let m = &bones[c[16 + k] as usize];
            let part = f32::from(c[20 + k]) / 255.0;
            p += Vec3::from_array(m.map(|r| Vec3::new(r[0], r[1], r[2]).dot(rest) + r[3])) * part;
        }
        let clip = camera * (Quat::from_rotation_y(yaw) * p + at).extend(1.0);
        let (x, y) = (clip.x / clip.w * 0.5 + 0.5, 0.5 - clip.y / clip.w * 0.5);
        let (x, y) = (x * size[0] as f32, y * size[1] as f32);
        out = [out[0].min(x), out[1].min(y), out[2].max(x), out[3].max(y)];
    }
    out
}

fn small() -> Scene {
    Scene {
        zone: morning(),
        size: [160, 120],
        turn: Quat::IDENTITY,
        ground: 0.0,
        grey: 0.0,
        haze: false,
    }
}
fn post<'a>(hero: &'a Hero, crowd: &'a Crowd) -> Group<'a> {
    Group {
        hero,
        file: POST,
        picture: (&[255; 16], [2, 2]),
        crowd,
    }
}
fn covers(p: &[[u8; 4]]) -> usize {
    p.iter().filter(|p| p[..3] != [0; 3]).count()
}

#[test]
fn one_of_a_crowd_is_where_the_near_one_would_be() {
    let hero = Hero::read(POST).unwrap();
    let library = Library::new(&hero, KINDS);
    let at = Vec3::new(0.4, -1.0, -8.0);
    let motion = Motion {
        velocity: Vec3::new(3.0, 0.0, 1.0),
        on_ground: true,
        ..Default::default()
    };
    let w = walked(&hero, &library, motion, 90, 0.0);
    let mut crowd = Crowd::default();
    let row = crowd.add(&stands(&w, at, Part::ALL)).unwrap();
    crowd.draw(row, 0, 0, Share::ALL, false);
    let Some((picture, _)) = shoot(&small(), &[post(&hero, &crowd)]) else {
        return eprintln!("no graphics card here: nothing checked");
    };
    let (mut p, mut bones) = (
        Player::new(&hero, w.steps.yaw()),
        [[[0.0; 4]; 3]; MOST_BONES],
    );
    (0..90).for_each(|_| p.go(&hero, motion, DT));
    p.matrices(&hero, &mut bones);
    let want = seen(&hero, &bones, p.yaw(), at, small().size);
    let there = |i: usize| (i % 160, i / 160);
    let on: Vec<_> = (0..picture.len())
        .filter(|&i| picture[i][..3] != [0; 3])
        .map(there)
        .collect();
    let got = [
        on.iter().map(|p| p.0).min().unwrap() as f32,
        on.iter().map(|p| p.1).min().unwrap() as f32,
        on.iter().map(|p| p.0).max().unwrap() as f32 + 1.0,
        on.iter().map(|p| p.1).max().unwrap() as f32 + 1.0,
    ];
    for (g, w) in got.iter().zip(want) {
        assert!((g - w).abs() <= 1.5, "{got:?} instead of {want:?}");
    }

    // Two that share the pattern are as good as one, and neither has all of it.
    let split = |shares: &[(f32, f32)]| {
        let mut crowd = Crowd::default();
        for &(from, to) in shares {
            let row = crowd.add(&stands(&w, at, Part::ALL)).unwrap();
            crowd.draw(row, 0, 0, Share { from, to }, false);
        }
        shoot(&small(), &[post(&hero, &crowd)]).unwrap().0
    };
    let (low, high) = (covers(&split(&[(0.0, 0.4)])), covers(&split(&[(0.4, 1.0)])));
    assert!(low > 0 && high > low, "{low} and {high}");
    assert!(split(&[(0.0, 0.4), (0.4, 1.0)]) == picture);
}

/// Past the border of a zone whose haze lies on all that stands there, somebody in a crowd has the colour of the sky too.
#[test]
fn past_the_border_of_a_hazy_zone_a_crowd_is_sky() {
    let hero = Hero::read(POST).unwrap();
    let library = Library::new(&hero, KINDS);
    let motion = Motion {
        on_ground: true,
        ..Default::default()
    };
    let w = walked(&hero, &library, motion, 1, 0.0);
    let mut crowd = Crowd::default();
    let row = crowd
        .add(&stands(&w, Vec3::new(0.0, -1.0, -8.0), Part::ALL))
        .unwrap();
    crowd.draw(row, 0, 0, Share::ALL, false);
    let shot = |haze| {
        // Haze and sky have their exposure already, and must not get this one too.
        let zone = ZoneRow {
            sun_col: [3.0, 2.8, 2.4, 1.5],
            ..morning()
        };
        let scene = Scene { zone, haze, ..small() };
        shoot(&scene, &[post(&hero, &crowd)]).map(|s| s.0)
    };
    let Some(clear) = shot(false) else {
        return eprintln!("no graphics card here: nothing checked");
    };
    let hazy = shot(true).unwrap();
    let has = |p: &[u8; 4], look: f32| p[3].abs_diff((look * 255.0).round() as u8) <= 1;
    let mut body = 0;
    for (c, h) in clear.iter().zip(&hazy) {
        if has(c, morning().sky_ground[3]) {
            body += 1;
            let sky = h.iter().zip(SKY).take(3).all(|(a, b)| a.abs_diff(b) <= 1);
            assert!(sky && has(h, SKY_LOOK), "{h:?} where the body is");
        }
    }
    assert!(body > 100, "only {body} pixels");
}

/// The one in light rises over the other: no hole at any height.
#[test]
fn in_a_crowd_too_one_body_turns_into_another() {
    let lit = Hero::read(POST).unwrap();
    let mut spirit = lit.clone();
    spirit.paints.iter_mut().for_each(|p| p.spirit = 1);
    let library = Library::new(&lit, KINDS);
    let w = walked(
        &lit,
        &library,
        Motion {
            on_ground: true,
            ..Default::default()
        },
        1,
        0.0,
    );
    let one = |hero: &Hero, parts: [Option<Part>; 2]| {
        let mut crowds = [Crowd::default(), Crowd::default()];
        for (crowd, part) in crowds.iter_mut().zip(parts) {
            if let Some(part) = part {
                let row = crowd
                    .add(&stands(&w, Vec3::new(0.0, -1.0, -8.0), part))
                    .unwrap();
                crowd.draw(row, 0, 0, Share::ALL, false);
            }
        }
        let group = |hero, crowd| Group {
            hero,
            file: POST,
            picture: (&[255; 16], [2, 2]),
            crowd,
        };
        shoot(
            &small(),
            &[group(hero, &crowds[0]), group(&spirit, &crowds[1])],
        )
        .map(|s| s.0)
    };
    let Some(whole) = one(&lit, [Some(Part::ALL), None]) else {
        return;
    };
    for cut in [0.3, 0.8, 1.2, 1.7] {
        let up = Part {
            to: cut,
            colours: -9.0,
            ..Part::ALL
        };
        let above = Part {
            from: cut,
            ..Part::ALL
        };
        let both = one(&lit, [Some(up), Some(above)]).unwrap();
        assert_eq!(covers(&both), covers(&whole), "{cut}");
        assert!(covers(&one(&lit, [Some(up), None]).unwrap()) < covers(&whole));
    }
}

/// Where somebody has a spot under them the ground is darker, and less so while they are in the air.
#[test]
fn a_soft_spot_is_under_the_feet() {
    let hero = Hero::read(POST).unwrap();
    let library = Library::new(&hero, KINDS);
    let w = walked(
        &hero,
        &library,
        Motion {
            on_ground: true,
            ..Default::default()
        },
        1,
        0.0,
    );
    let turn = Quat::from_rotation_x(-0.5);
    let dark = |high: f32, haze| {
        let mut crowd = Crowd::default();
        let row = crowd
            .add(&stands(&w, Vec3::new(0.0, -5.0 + high, -9.0), Part::ALL))
            .unwrap();
        crowd.spot(row, 0, 1.0);
        let scene = Scene {
            turn,
            ground: -5.0,
            grey: 0.5,
            haze,
            ..small()
        };
        let group = Group {
            hero: &hero,
            file: POST,
            picture: (&[255; 16], [2, 2]),
            crowd: &crowd,
        };
        let (p, _) = shoot(&scene, &[group])?;
        Some((p.iter().map(|p| p[0]).min().unwrap(), p[0][0]))
    };
    let Some((standing, around)) = dark(0.0, false) else {
        return;
    };
    let jumping = dark(1.0, false).unwrap().0;
    assert!(
        standing + 30 < around && standing + 10 < jumping && jumping < around,
        "{standing} {jumping} {around}"
    );
    // The ground is sky past the border of a hazy zone, and a spot would stay on that.
    let (past, around) = dark(0.0, true).unwrap();
    assert_eq!(past, around, "a spot in the sky");
}

#[test]
fn a_crowd_has_room_for_all_and_no_more() {
    let hero = Hero::read(POST).unwrap();
    let library = Library::new(&hero, KINDS);
    let w = walked(&hero, &library, Motion::default(), 1, 0.0);
    let mut crowd = Crowd::default();
    for i in 0..ROWS as u32 {
        assert_eq!(crowd.add(&stands(&w, Vec3::ZERO, Part::ALL)), Some(i));
        crowd.draw(i, i % 200, i as usize % LEVELS, Share::ALL, true);
        crowd.spot(i, i % 200, 1.0);
        assert_eq!(crowd.ask(i, i % 200, false), (i as usize) < ASKED);
    }
    assert_eq!(crowd.add(&stands(&w, Vec3::ZERO, Part::ALL)), None);
    let mut order = Vec::new();
    let lists = crowd.order(&mut order);
    assert_eq!(order.len(), ROWS * 3);
    assert_eq!(lists.iter().map(|l| l.len()).sum::<usize>(), order.len());
    assert_eq!(lists[2 * LEVELS].len(), ROWS);
    crowd.clear();
    assert!(crowd.rows().is_empty() && crowd.order(&mut order).iter().all(|l| l.is_empty()));
    assert_eq!((size_of::<Asks>() % 16, FOUND % 24, KEPT % 48), (0, 0, 0));
}

#[test]
fn look() {
    let Ok(dir) = std::env::var("CROWD_LOOK") else {
        return;
    };
    let read = |n: &str| std::fs::read(format!("{dir}/{n}")).unwrap();
    let files =
        ["rook", "spirit"].map(|n| (read(&format!("{n}.wshero")), read(&format!("{n}.rgba"))));
    let heroes = [&files[0].0, &files[1].0].map(|f| Hero::read(f).unwrap());
    let libraries = heroes.each_ref().map(|h| Library::new(h, KINDS));
    // A row for each level: near enough to look at, so nobody is as near as this in a game.
    let mut crowds = [Crowd::default(), Crowd::default()];
    let ride = |bank| {
        Some(Ride {
            yaw: 0.6,
            bank,
            speed: 0.7,
            low: 0.2,
            face: Vec3::Y,
        })
    };
    for level in 0..LEVELS {
        for i in 0..10 {
            let who = i % 2;
            let speed = [0.0, 1.6, 4.2, 6.6, 9.8][i / 2];
            let on = level != 1 && i > 7;
            let velocity = Vec3::new(speed * 0.55, 0.0, speed * 0.83);
            let motion = Motion {
                velocity,
                on_ground: true,
                ride: if on { ride(-0.8) } else { None },
                ..Default::default()
            };
            let w = walked(
                &heroes[who],
                &libraries[who],
                motion,
                80,
                i as f32 * 0.37 + level as f32 * 0.2,
            );
            let at = Vec3::new(
                (i as f32 - 4.5) * 1.35,
                -2.2 + level as f32 * 0.02,
                -9.0 - level as f32 * 3.4,
            );
            let row = crowds[who].add(&stands(&w, at, Part::ALL)).unwrap();
            crowds[who].draw(row, 0, level, Share::ALL, on);
            crowds[who].spot(row, 0, 1.0);
        }
    }
    for (name, zone, grey) in [("day", morning(), 0.35), ("night", night(), 0.012)] {
        let scene = Scene {
            zone,
            size: [1600, 900],
            turn: Quat::from_rotation_x(-0.12),
            ground: -2.2,
            grey,
            haze: false,
        };
        let sizes = [[1024, 1280], [512, 512]];
        let groups: Vec<_> = (0..2)
            .map(|i| Group {
                hero: &heroes[i],
                file: &files[i].0,
                picture: (&files[i].1, sizes[i]),
                crowd: &crowds[i],
            })
            .collect();
        let (picture, took) = shoot(&scene, &groups).unwrap();
        println!("{name}: bones {:.3} ms, drawn {:.3} ms", took[0], took[1]);
        std::fs::write(format!("{dir}/crowd-{name}.rgba"), picture.as_flattened()).unwrap();
    }
}

/// Two steps side by side, the same body in the same pose, from where one grows into the other: nobody may see
/// that. `CROWD_LOOK`: as above.
#[test]
fn look_at_the_steps() {
    let Ok(dir) = std::env::var("CROWD_LOOK") else {
        return;
    };
    let read = |n: &str| std::fs::read(format!("{dir}/{n}")).unwrap();
    let files =
        ["rook", "spirit"].map(|n| (read(&format!("{n}.wshero")), read(&format!("{n}.rgba"))));
    let heroes = [&files[0].0, &files[1].0].map(|f| Hero::read(f).unwrap());
    let libraries = heroes.each_ref().map(|h| Library::new(h, KINDS));
    for (metres, heavy) in [(32.0, 0), (75.0, 1)] {
        let mut crowds = [Crowd::default(), Crowd::default()];
        for i in 0..12 {
            let who = i % 2;
            let speed = [0.0, 1.6, 4.2, 6.6, 9.8, 9.8][i / 2];
            let on = i > 9;
            let ride = Ride {
                yaw: 0.6,
                bank: -0.8,
                speed: 0.7,
                low: 0.2,
                face: Vec3::Y,
            };
            let motion = Motion {
                velocity: Vec3::new(speed * 0.55, 0.0, speed * 0.83),
                on_ground: true,
                ride: on.then_some(ride),
                ..Default::default()
            };
            let phase = i as f32 * 0.37;
            let w = walked(&heroes[who], &libraries[who], motion, 80, phase);
            for side in 0..2 {
                // As close together as the picture allows, so that both are seen from the same side.
                let x = (i as f32 - 5.5) * 2.9 + side as f32 * 1.4 - 0.7;
                let at = Vec3::new(x, -2.2, -metres);
                let row = crowds[who].add(&stands(&w, at, Part::ALL)).unwrap();
                crowds[who].draw(row, 0, heavy + side, Share::ALL, on);
                crowds[who].spot(row, 0, 1.0);
            }
        }
        for (name, zone, grey) in [("day", morning(), 0.35), ("night", night(), 0.012)] {
            let scene = Scene {
                zone,
                size: [1600, 900],
                turn: Quat::IDENTITY,
                ground: -2.2,
                grey,
                haze: false,
            };
            let sizes = [[1024, 1280], [512, 512]];
            let groups: Vec<_> = (0..2)
                .map(|i| Group {
                    hero: &heroes[i],
                    file: &files[i].0,
                    picture: (&files[i].1, sizes[i]),
                    crowd: &crowds[i],
                })
                .collect();
            let (picture, _) = shoot(&scene, &groups).unwrap();
            let to = format!("{dir}/steps-{metres}-{name}.rgba");
            std::fs::write(to, picture.as_flattened()).unwrap();
        }
    }
}

#[test]
fn the_moments_come_one_after_the_other_and_fill_their_room() {
    let hero = Hero::read(POST).unwrap();
    let mut filling = gpu::crowd::Filling::new(&hero, KINDS);
    let mut there = 0;
    while let Some((at, some)) = filling.next(&hero) {
        assert_eq!(at, there);
        there += some.len();
    }
    assert!(filling.whole());
    assert_eq!(there, Library::new(&hero, KINDS).len() * hero.bones.len());
}
