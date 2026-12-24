//! What has holes asks its surface twice, and `ws_tex` keeps the first picture for the second time. Here it has to
//! give what `ws_tex_read` gives, to the bit. On this machine's own card; without one the tests say so and pass.

use bytemuck::{Pod, Zeroable};
use gpu::rows::{FrameRow, InstanceRow, LampRow, MaterialRow, NONE, ZoneRow};
use gpu::wgsl::{Alpha, ZoneShader};
use wgpu::util::DeviceExt as _;

const ASKS: usize = 8192;
/// Layers of the pool, eight tiles in each.
const LAYERS: u32 = 8;
/// Width, height, and flags: 1 sRGB, 2 repeats.
const PICTURES: [[u32; 3]; 4] = [[300, 260, 2], [240, 240, 1], [500, 90, 3], [128, 700, 0]];
/// The side of the drawn picture.
const SIDE: u32 = 128;

/// Reads two pictures, or one at two places. Its opacity is the first one's, as with every leaf.
const LEAF: &str = "fn surface_leaf(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let a = ws_tex(m, 0u, p.uv, p.ddx_uv, p.ddy_uv);
  let b = ws_tex(m, 1u, p.col.xy, p.extra.xy, p.extra.zw);
  return Surface(a.rgb, a.a, b.rgb, b.a, vec3f(0.0), 0.0, 0.0);
}";

const ENTRIES: &str = "
struct Look { uv: vec2f, dx: vec2f, dy: vec2f, row: u32, other: u32 }
struct Ask { a: Look, b: Look }
struct Seen { first: array<vec4f, 2>, second: array<vec4f, 2>, read: array<vec4f, 2> }
@group(1) @binding(0) var<storage, read> asks: array<Ask>;
@group(1) @binding(1) var<storage, read_write> seen: array<Seen>;
@compute @workgroup_size(64) fn twice(@builtin(global_invocation_id) id: vec3u) {
  let ask = asks[id.x];
  var p: PixelIn;
  p.uv = ask.a.uv; p.ddx_uv = ask.a.dx; p.ddy_uv = ask.a.dy;
  p.col = vec4f(ask.b.uv, 0.0, 0.0); p.extra = vec4f(ask.b.dx, ask.b.dy);
  var m: MaterialRow;
  m.tex[0] = ask.a.row; m.tex[1] = ask.b.row;
  var z: ZoneRow;
  let one = surface_leaf(p, m, z);
  let two = surface_leaf(p, m, z);
  seen[id.x].first = array(vec4f(one.color, one.alpha), vec4f(one.nrm, one.rough));
  seen[id.x].second = array(vec4f(two.color, two.alpha), vec4f(two.nrm, two.rough));
  seen[id.x].read = array(ws_tex_read(ask.a.row, ask.a.uv, ask.a.dx, ask.a.dy),
                          ws_tex_read(ask.b.row, ask.b.uv, ask.b.dx, ask.b.dy));
}
// One triangle over the whole target for the engine's own `fs`. Its depth makes the steps differ.
@vertex fn whole(@builtin(vertex_index) index: u32) -> Varying {
  let at = vec2f(f32(index & 1u), f32(index >> 1u)) * 4.0 - 1.0;
  let w = 1.0 + 6.0 * f32(index);
  var o: Varying;
  o.clip = vec4f(at, 0.5, 1.0) * w;
  o.pos = vec3f(at, 0.0);
  o.to_eye = vec3f(-at, 5.0);
  o.nrm = vec3f(0.0, 0.0, 1.0);
  o.uv = at * 0.7;
  o.col = vec4f(at.yx * 0.4 + 0.3, 1.0, 1.0);
  o.extra = vec4f(0.002, 0.001, -0.001, 0.003);
  o.light = vec2f(1.0);
  o.ids = vec4u(0u, 0u, 110u << 16u, 0u);
  return o;
}";

/// Between two equal calls the texture's row turns into another's. Only a call that reads the table sees that.
const CHANGED: &str = "
@compute @workgroup_size(64) fn changed(@builtin(global_invocation_id) id: vec3u) {
  let a = asks[id.x].a;
  var m: MaterialRow;
  m.tex[0] = a.row;
  seen[id.x].first[0] = ws_tex(m, 0u, a.uv, a.dx, a.dy);
  ws_tex_table[a.row] = ws_tex_table[a.other];
  seen[id.x].second[0] = ws_tex(m, 0u, a.uv, a.dx, a.dy);
  seen[id.x].read[0] = ws_tex_read(a.row, a.uv, a.dx, a.dy);
}";

/// Where `ws_tex` tells whether it has seen this before.
const TOLD: &str = "if (all(from_here == ws_kept_from) && all(step == ws_kept_step))";

#[repr(C)]
#[derive(Clone, Copy, Default, Pod, Zeroable)]
struct Look {
    uv: [f32; 2],
    dx: [f32; 2],
    dy: [f32; 2],
    row: u32,
    /// The row that `changed` puts in its place.
    other: u32,
}
type Ask = [Look; 2];
/// The bits of both looks: from the first call, from the second, and from `ws_tex_read`.
type Seen = [[[u32; 4]; 2]; 3];

struct Dice(u32);
impl Dice {
    fn next(&mut self) -> u32 {
        self.0 = self.0.wrapping_mul(747_796_405).wrapping_add(2_891_336_453);
        let x = ((self.0 >> ((self.0 >> 28) + 4)) ^ self.0).wrapping_mul(277_803_737);
        (x >> 22) ^ x
    }
    fn part(&mut self) -> f32 {
        (self.next() >> 8) as f32 / (1 << 24) as f32
    }
    /// From less than a texel to a good part of the picture, either way.
    fn step(&mut self) -> f32 {
        let size = (-13.0 + 11.0 * self.part()).exp2();
        if self.next() & 1 == 0 { size } else { -size }
    }
}

/// The row of an ask in the table: each has its own, a copy of a picture's.
fn own(ask: usize) -> u32 {
    (PICTURES.len() + ask) as u32
}

/// The table as shade.wgsl describes it: the pictures' rows and the asks' own, then mips, then tiles. One tile
/// in nine isn't loaded.
fn table(dice: &mut Dice) -> Vec<u32> {
    let mut rows = Vec::new();
    let mut rest = Vec::new();
    let start = (PICTURES.len() + ASKS) * 4;
    for [w, h, flags] in PICTURES {
        let mips = w.max(h).ilog2() + 1;
        let first = rest.len();
        rows.push([(start + first) as u32, mips, flags, w | h << 16]);
        rest.resize(first + mips as usize * 4, 0);
        for mip in 0..mips {
            let [w, h] = [w, h].map(|x| (x >> mip).max(1));
            let [across, down] = [w, h].map(|x| (x - 1) / 120 + 1);
            let row = [
                (start + rest.len()) as u32,
                across,
                4 | 4 << 16,
                w | h << 16,
            ];
            rest[first + mip as usize * 4..][..4].copy_from_slice(&row);
            for _ in 0..across * down {
                let slot = dice.next() % (LAYERS * 8);
                rest.push(if dice.next().is_multiple_of(9) {
                    NONE
                } else {
                    slot
                });
            }
        }
        rest.resize(rest.len().next_multiple_of(4), NONE);
    }
    for ask in 0..ASKS {
        rows.push(rows[ask % PICTURES.len()]);
    }
    [rows.concat(), rest].concat()
}

/// Each second look is the first one with one thing changed, so a cache that forgets that thing shows.
fn asks(dice: &mut Dice) -> Vec<Ask> {
    let ask = |i: usize| {
        let mut two = || [0; 2].map(|_| dice.step());
        let (dx, dy) = (two(), two());
        let a = Look {
            uv: [0; 2].map(|_| dice.part() * 4.0 - 1.5),
            dx,
            dy,
            row: own(i),
            other: ((i + 1) % PICTURES.len()) as u32,
        };
        let mut b = a;
        match i / PICTURES.len() % 9 {
            0 => {}
            1 => b.row = a.other,
            2 => b.uv[0] += 0.37,
            3 => b.uv[1] += 0.37,
            4 => b.dx[0] *= 5.0,
            5 => b.dx[1] *= 5.0,
            6 => b.dy[0] *= 5.0,
            7 => b.dy[1] *= 5.0,
            _ => {
                b.uv = [0; 2].map(|_| dice.part());
                b.dx = [0; 2].map(|_| dice.step());
                b.row = a.other;
            }
        }
        [a, b]
    };
    (0..ASKS).map(ask).collect()
}

struct Card {
    device: wgpu::Device,
    queue: wgpu::Queue,
    table: Vec<u32>,
    tiles: [wgpu::TextureView; 2],
    sampler: wgpu::Sampler,
}

impl Card {
    fn new(dice: &mut Dice) -> Option<Card> {
        let instance = wgpu::Instance::default();
        let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
        let (device, queue) =
            pollster::block_on(adapter.request_device(&Default::default())).ok()?;
        let texels: Vec<u32> = (0..512 * 256 * LAYERS).map(|_| dice.next()).collect();
        let tiles = device.create_texture_with_data(
            &queue,
            &wgpu::TextureDescriptor {
                label: None,
                size: wgpu::Extent3d {
                    width: 512,
                    height: 256,
                    depth_or_array_layers: LAYERS,
                },
                mip_level_count: 1,
                sample_count: 1,
                dimension: wgpu::TextureDimension::D2,
                format: wgpu::TextureFormat::Rgba8Unorm,
                usage: wgpu::TextureUsages::TEXTURE_BINDING,
                view_formats: &[wgpu::TextureFormat::Rgba8UnormSrgb],
                texture_binding_view_dimension: None,
            },
            wgpu::util::TextureDataOrder::LayerMajor,
            bytemuck::cast_slice(&texels),
        );
        let formats = [
            wgpu::TextureFormat::Rgba8Unorm,
            wgpu::TextureFormat::Rgba8UnormSrgb,
        ];
        let tiles = formats.map(|format| {
            tiles.create_view(&wgpu::TextureViewDescriptor {
                format: Some(format),
                ..Default::default()
            })
        });
        let sampler = device.create_sampler(&wgpu::SamplerDescriptor {
            mag_filter: wgpu::FilterMode::Linear,
            min_filter: wgpu::FilterMode::Linear,
            ..Default::default()
        });
        let table = table(dice);
        Some(Card {
            device,
            queue,
            table,
            tiles,
            sampler,
        })
    }

    fn module(&self, code: &str) -> wgpu::ShaderModule {
        self.device
            .create_shader_module(wgpu::ShaderModuleDescriptor {
                label: None,
                source: wgpu::ShaderSource::Wgsl(code.into()),
            })
    }

    fn store(&self, bytes: &[u8], usage: wgpu::BufferUsages) -> wgpu::Buffer {
        self.device
            .create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: None,
                contents: bytes,
                usage,
            })
    }

    fn group(
        &self,
        layout: &wgpu::BindGroupLayout,
        entries: &[(u32, wgpu::BindingResource)],
    ) -> wgpu::BindGroup {
        let entries: Vec<_> = entries
            .iter()
            .map(|(binding, resource)| wgpu::BindGroupEntry {
                binding: *binding,
                resource: resource.clone(),
            })
            .collect();
        self.device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: None,
            layout,
            entries: &entries,
        })
    }

    /// The table, the tiles and their sampler, where shade.wgsl has them.
    fn pictures<'a>(&'a self, table: &'a wgpu::Buffer) -> Vec<(u32, wgpu::BindingResource<'a>)> {
        vec![
            (8, table.as_entire_binding()),
            (9, wgpu::BindingResource::TextureView(&self.tiles[0])),
            (10, wgpu::BindingResource::Sampler(&self.sampler)),
            (11, wgpu::BindingResource::TextureView(&self.tiles[1])),
        ]
    }

    fn read<T: Pod>(&self, mut encoder: wgpu::CommandEncoder, from: &wgpu::Buffer) -> Vec<T> {
        let back = self.device.create_buffer(&wgpu::BufferDescriptor {
            label: None,
            size: from.size(),
            usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        encoder.copy_buffer_to_buffer(from, 0, &back, 0, from.size());
        self.queue.submit([encoder.finish()]);
        back.slice(..)
            .map_async(wgpu::MapMode::Read, |r| r.expect("map"));
        self.device
            .poll(wgpu::PollType::wait_indefinitely())
            .expect("poll");
        bytemuck::pod_collect_to_vec(&back.slice(..).get_mapped_range().expect("mapped")[..])
    }

    fn ask(&self, code: &str, entry: &str, asks: &[Ask]) -> Vec<Seen> {
        let pipeline = self
            .device
            .create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
                label: None,
                layout: None,
                module: &self.module(code),
                entry_point: Some(entry),
                compilation_options: Default::default(),
                cache: None,
            });
        let storage = wgpu::BufferUsages::STORAGE;
        let table = self.store(bytemuck::cast_slice(&self.table), storage);
        let asks_there = self.store(bytemuck::cast_slice(asks), storage);
        let seen = vec![0u8; size_of_val(asks) / size_of::<Ask>() * size_of::<Seen>()];
        let seen = self.store(&seen, storage | wgpu::BufferUsages::COPY_SRC);
        let ours = self.group(&pipeline.get_bind_group_layout(0), &self.pictures(&table));
        let tests = [
            (0, asks_there.as_entire_binding()),
            (1, seen.as_entire_binding()),
        ];
        let tests = self.group(&pipeline.get_bind_group_layout(1), &tests);
        let mut encoder = self.device.create_command_encoder(&Default::default());
        {
            let mut pass = encoder.begin_compute_pass(&Default::default());
            pass.set_pipeline(&pipeline);
            pass.set_bind_group(0, &ours, &[]);
            pass.set_bind_group(1, &tests, &[]);
            pass.dispatch_workgroups(asks.len().div_ceil(64) as u32, 1, 1);
        }
        self.read(encoder, &seen)
    }

    /// What the engine's own `fs` draws of the leaf, as bits. A hole keeps the ground's -1.
    fn draw(&self, code: &str) -> Vec<[u32; 4]> {
        let module = self.module(code);
        let format = wgpu::TextureFormat::Rgba32Float;
        let pipeline = self
            .device
            .create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                label: None,
                layout: None,
                vertex: wgpu::VertexState {
                    module: &module,
                    entry_point: Some("whole"),
                    compilation_options: Default::default(),
                    buffers: &[],
                },
                primitive: Default::default(),
                depth_stencil: None,
                multisample: Default::default(),
                fragment: Some(wgpu::FragmentState {
                    module: &module,
                    entry_point: Some("fs"),
                    compilation_options: Default::default(),
                    targets: &[Some(format.into())],
                }),
                multiview_mask: None,
                cache: None,
            });
        let frame = FrameRow {
            blend: [100.0, 200.0, 0.0, 0.0],
            ..Zeroable::zeroed()
        };
        let zone = ZoneRow {
            sun_dir: [0.0, 0.6, 0.8, 0.0],
            sun_col: [3.0, 2.8, 2.5, 1.0],
            amb_up: [0.4, 0.5, 0.6, 0.0],
            amb_down: [0.2, 0.2, 0.1, 0.0],
            ..Default::default()
        };
        let mut textures = [NONE; 16];
        textures[..2].copy_from_slice(&[0, 1]);
        let material = MaterialRow {
            params: Zeroable::zeroed(),
            textures,
        };
        let storage = wgpu::BufferUsages::STORAGE;
        let frame = self.store(bytemuck::bytes_of(&frame), wgpu::BufferUsages::UNIFORM);
        let rows = [
            (4, vec![0; size_of::<InstanceRow>()]),
            (5, bytemuck::bytes_of(&zone).to_vec()),
            (6, bytemuck::bytes_of(&material).to_vec()),
            (7, vec![0; 16]),
            (14, vec![0; size_of::<LampRow>()]),
        ]
        .map(|(binding, bytes)| (binding, self.store(&bytes, storage)));
        let table = self.store(bytemuck::cast_slice(&self.table), storage);
        let mut entries = self.pictures(&table);
        entries.push((0, frame.as_entire_binding()));
        entries.extend(rows.iter().map(|(at, b)| (*at, b.as_entire_binding())));
        let group = self.group(&pipeline.get_bind_group_layout(0), &entries);
        let size = wgpu::Extent3d {
            width: SIDE,
            height: SIDE,
            depth_or_array_layers: 1,
        };
        let target = self.device.create_texture(&wgpu::TextureDescriptor {
            label: None,
            size,
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
            view_formats: &[],
            texture_binding_view_dimension: None,
        });
        let out = self.store(
            &vec![0; (SIDE * SIDE * 16) as usize],
            wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::COPY_SRC,
        );
        let mut encoder = self.device.create_command_encoder(&Default::default());
        {
            let ground = wgpu::Color {
                r: -1.0,
                g: -1.0,
                b: -1.0,
                a: -1.0,
            };
            let view = target.create_view(&Default::default());
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &view,
                    depth_slice: None,
                    resolve_target: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(ground),
                        store: wgpu::StoreOp::Store,
                    },
                })],
                ..Default::default()
            });
            pass.set_pipeline(&pipeline);
            pass.set_bind_group(0, &group, &[]);
            pass.draw(0..3, 0..1);
        }
        encoder.copy_texture_to_buffer(
            target.as_image_copy(),
            wgpu::TexelCopyBufferInfo {
                buffer: &out,
                layout: wgpu::TexelCopyBufferLayout {
                    offset: 0,
                    bytes_per_row: Some(SIDE * 16),
                    rows_per_image: None,
                },
            },
            size,
        );
        self.read(encoder, &out)
    }
}

/// The module of a leaf as the engine makes it, and our entries behind it.
fn code() -> String {
    let leaf = ZoneShader {
        name: "leaf".into(),
        wgsl: LEAF.into(),
        moves: false,
    };
    gpu::wgsl::group(&[leaf], Alpha::Mask) + ENTRIES
}

/// The same, but nothing is kept.
fn forgetful(code: &str) -> String {
    swap(code, "const WS_KEEPS = true;", "const WS_KEEPS = false;")
}

fn swap(code: &str, from: &str, to: &str) -> String {
    assert_eq!(code.matches(from).count(), 1, "{from}");
    code.replace(from, to)
}

/// How many asks got another picture than their own, in either call.
fn wrong(all: &[Seen]) -> usize {
    all.iter()
        .filter(|[first, second, read]| first != read || second != read)
        .count()
}

#[test]
fn a_kept_picture_is_the_one_that_was_asked_for() {
    let mut dice = Dice(1);
    let Some(card) = Card::new(&mut dice) else {
        return eprintln!("no graphics card, so nothing was tested");
    };
    let asks = asks(&mut dice);
    let code = code();
    let all = card.ask(&code, "twice", &asks);
    let differ = all.iter().filter(|s| s[2][0] != s[2][1]).count();
    assert!(differ > ASKS / 2, "only {differ} have two looks to mix up");
    assert_eq!(wrong(&all), 0, "of {ASKS}");
    // Had it forgotten one of the things it compares, this would have shown.
    for (what, told) in [
        ("all but the texture", "if (from_here.x == ws_kept_from.x)"),
        (
            "the texture",
            "if (all(from_here.yzw == ws_kept_from.yzw) && all(step == ws_kept_step))",
        ),
        (
            "the place",
            "if (all(from_here.xw == ws_kept_from.xw) && all(step == ws_kept_step))",
        ),
        ("the steps", "if (all(from_here.xyz == ws_kept_from.xyz))"),
    ] {
        let n = wrong(&card.ask(&swap(&code, TOLD, told), "twice", &asks));
        eprintln!("a cache that forgets {what}: {n} of {ASKS} wrong");
        assert!(n > ASKS / 50, "forgets {what}, and only {n} are wrong");
    }
}

/// Two looks whose steps down differ, but add up to the same: once the cache compared only that sum.
#[test]
fn steps_down_with_the_same_sum_are_told_apart() {
    let mut dice = Dice(2);
    let Some(card) = Card::new(&mut dice) else {
        return eprintln!("no graphics card, so nothing was tested");
    };
    let mut asks = asks(&mut dice);
    for [a, b] in &mut asks {
        let y = (-10.0 + (dice.next() % 6) as f32).exp2();
        a.dx = [y / 8.0, 0.0];
        a.dy = [y, 0.0];
        *b = *a;
        b.dy = [y * 5.0, y * -4.0];
    }
    let n = wrong(&card.ask(&code(), "twice", &asks));
    assert_eq!(n, 0, "of {ASKS} got the picture of another step");
}

#[test]
fn the_second_call_leaves_the_table_alone() {
    let mut dice = Dice(3);
    let Some(card) = Card::new(&mut dice) else {
        return eprintln!("no graphics card, so nothing was tested");
    };
    let asks = asks(&mut dice);
    let code = swap(
        &(code() + CHANGED),
        "var<storage, read> ws_tex_table",
        "var<storage, read_write> ws_tex_table",
    );
    let kept = card.ask(&code, "changed", &asks);
    let shows = kept.iter().filter(|s| s[2][0] != s[0][0]).count();
    assert!(
        shows > ASKS * 9 / 10,
        "only {shows} would show a second read"
    );
    assert!(kept.iter().all(|s| s[1][0] == s[0][0]), "read it again");
    // Without the cache each second call does see the new row.
    let read = card.ask(&forgetful(&code), "changed", &asks);
    assert!(read.iter().all(|s| s[1][0] == s[2][0]));
}

#[test]
fn a_leaf_is_drawn_as_without_the_cache_to_the_bit() {
    let Some(card) = Card::new(&mut Dice(4)) else {
        return eprintln!("no graphics card, so nothing was tested");
    };
    let code = code();
    let (kept, read) = (card.draw(&code), card.draw(&forgetful(&code)));
    let holes = read.iter().filter(|p| p[0] == (-1f32).to_bits()).count();
    eprintln!("{holes} holes in {} pixels", read.len());
    assert!(holes > read.len() / 10 && holes < read.len() * 9 / 10);
    let other = kept.iter().zip(&read).filter(|(a, b)| a != b).count();
    assert_eq!(other, 0, "of {} pixels have another colour", read.len());
}
