//! Which copies of a page go on the list: all that the next step would draw, and few others. On this machine's own card;
//! without one the test says so and passes.

use bytemuck::Zeroable;
use gpu::rows::{CellRow, FrameRow, InstanceRow, PartShape, PoolSizes, whole_page};
use wgpu::util::DeviceExt as _;

const PAGE: usize = 4096;
/// From cells.wgsl and cut.wgsl.
const CELLS_AT: usize = 12_296;
const MODELS_AT: usize = 135_176;
const SHAPES_FROM: usize = 921_608;
const COPIES: u32 = 2;
const PAGES: usize = 96;
const MODELS: usize = 6;
const RUNS: usize = 5;
const A_RUN: usize = 70;
const ALL: usize = PAGES * RUNS * A_RUN;

/// The same numbers every time.
struct Dice(u32);
impl Dice {
    fn part(&mut self) -> f32 {
        self.0 = self.0.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        (self.0 >> 8) as f32 / (1 << 24) as f32
    }
    fn from(&mut self, a: f32, b: f32) -> f32 {
        a + (b - a) * self.part()
    }
    fn one_of<T: Copy>(&mut self, all: &[T]) -> T {
        all[(self.part() * all.len() as f32) as usize]
    }
}

struct Card {
    device: wgpu::Device,
    queue: wgpu::Queue,
    steps: [wgpu::ComputePipeline; 2],
    cover: wgpu::TextureView,
}

impl Card {
    fn new() -> Option<Card> {
        let instance = wgpu::Instance::default();
        let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
        let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).ok()?;
        let all = gpu::wgsl::cut_steps(&PoolSizes::LAPTOP);
        let steps = ["main", "place"].map(|name| {
            let (entry, code) = all.iter().find(|s| s.0 == name).unwrap();
            let module = device.create_shader_module(wgpu::ShaderModuleDescriptor { label: None, source: wgpu::ShaderSource::Wgsl(code.clone().into()) });
            device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
                label: None,
                layout: None,
                module: &module,
                entry_point: Some(entry),
                compilation_options: Default::default(),
                cache: None,
            })
        });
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
        let cover = cover.create_view(&Default::default());
        Some(Card { device, queue, steps, cover })
    }

    fn store<T: bytemuck::NoUninit>(&self, rows: &[T], more: wgpu::BufferUsages) -> wgpu::Buffer {
        let usage = wgpu::BufferUsages::COPY_SRC | more;
        self.device.create_buffer_init(&wgpu::util::BufferInitDescriptor { label: None, contents: bytemuck::cast_slice(rows), usage })
    }

    fn run(&self, step: usize, own: &[(u32, &wgpu::Buffer)], groups: u32) {
        let pipeline = &self.steps[step];
        let entries: Vec<_> = own.iter().map(|&(binding, b)| wgpu::BindGroupEntry { binding, resource: b.as_entire_binding() }).collect();
        let group = |n, entries: &[wgpu::BindGroupEntry<'_>]| {
            let layout = &pipeline.get_bind_group_layout(n);
            self.device.create_bind_group(&wgpu::BindGroupDescriptor { label: None, layout, entries })
        };
        let hides = wgpu::BindGroupEntry { binding: 0, resource: wgpu::BindingResource::TextureView(&self.cover) };
        let (first, second) = (group(0, &entries), group(1, &[hides]));
        let mut encoder = self.device.create_command_encoder(&Default::default());
        {
            let mut pass = encoder.begin_compute_pass(&Default::default());
            pass.set_pipeline(pipeline);
            pass.set_bind_group(0, &first, &[]);
            pass.set_bind_group(1, &second, &[]);
            pass.dispatch_workgroups(groups, 1, 1);
        }
        self.queue.submit([encoder.finish()]);
    }

    fn read(&self, from: &wgpu::Buffer) -> Vec<u32> {
        let usage = wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST;
        let back = self.device.create_buffer(&wgpu::BufferDescriptor { label: None, size: from.size(), usage, mapped_at_creation: false });
        let mut encoder = self.device.create_command_encoder(&Default::default());
        encoder.copy_buffer_to_buffer(from, 0, &back, 0, from.size());
        self.queue.submit([encoder.finish()]);
        back.slice(..).map_async(wgpu::MapMode::Read, |r| r.expect("map"));
        self.device.poll(wgpu::PollType::wait_indefinitely()).expect("poll");
        let view = back.slice(..).get_mapped_range().expect("mapped");
        bytemuck::pod_collect_to_vec(&view[..])
    }
}

/// Everything that `place` puts on the list of instances, whatever its order.
fn drawn(card: &Card, frame: &wgpu::Buffer, pages: &wgpu::Buffer, tables: &wgpu::Buffer, spots: &wgpu::Buffer, many: u32) -> Vec<Vec<u32>> {
    const WORDS: usize = size_of::<InstanceRow>() / 4;
    let storage = wgpu::BufferUsages::STORAGE;
    let still = InstanceRow { transform: [1., 0., 0., 0., 0., 1., 0., 0., 0., 0., 1., 0.], tint: [1.0; 4], cell: InstanceRow::cell([1, -1]), ..Zeroable::zeroed() };
    let mut instances = vec![InstanceRow::zeroed(); ALL + 2];
    instances[0] = still;
    // The only mover, a little to the side.
    instances[1] = InstanceRow { transform: [1., 0., 0., 30., 0., 1., 0., 5., 0., 0., 1., -20.], ..still };
    let instances = card.store(&instances, storage);
    let chores = card.store(&vec![0u32; ALL * 4], storage);
    let next = card.store(&[0u32; 136], storage);
    let done = card.store(&[0, 0, 0, many, 0, 0, 0, 0], storage);
    card.run(1, &[(0, frame), (1, pages), (3, spots), (4, tables), (5, &chores), (6, &instances), (7, &next), (8, &done)], many.div_ceil(64));
    let made = card.read(&next)[4] as usize;
    let rows = card.read(&instances);
    let mut rows: Vec<Vec<u32>> = rows[2 * WORDS..][..made * WORDS].chunks(WORDS).map(<[u32]>::to_vec).collect();
    rows.sort_unstable();
    rows
}

#[test]
fn the_list_has_every_copy_that_is_drawn_and_few_others() {
    let Some(card) = Card::new() else { return eprintln!("no graphics card, so nothing was tested") };
    let (storage, uniform) = (wgpu::BufferUsages::STORAGE, wgpu::BufferUsages::UNIFORM);
    let mut dice = Dice(7);
    let mut tables = vec![0u32; SHAPES_FROM + MODELS * 5];
    // The two movers' poses would come one after another, from `movers` on.
    let cell = CellRow { part_count: MODELS as u32, movers: 1, cell: [1, -1], open: 3, ..Zeroable::zeroed() };
    tables[CELLS_AT..][..16].copy_from_slice(bytemuck::cast_slice(bytemuck::bytes_of(&cell)));
    let mut balls = Vec::new();
    for m in 0..MODELS {
        // One stands beside its own middle, so its foot isn't in its ball.
        let ball = if m == 0 { [9.0, 1.0, 0.0, 1.5] } else { [0.0, m as f32 * 0.5, 0.0, m as f32 * 0.8] };
        let row = &mut tables[MODELS_AT + m * 8..][..8];
        (row[0], row[1], row[2]) = (m as u32, 1, (m % 2) as u32);
        row[4..].copy_from_slice(bytemuck::cast_slice(&ball));
        let shape = PartShape { sphere: ball, error: f32::INFINITY };
        tables[SHAPES_FROM + m * 5..][..5].copy_from_slice(bytemuck::cast_slice(bytemuck::bytes_of(&shape)));
        balls.push(ball);
    }
    let (mut pages, mut entries, mut spots) = (vec![0u32; PAGE * PAGES], Vec::new(), Vec::new());
    for p in 0..PAGES {
        let page = &mut pages[p * PAGE..][..PAGE];
        let mover = if p % 16 == 15 { 0i32 } else { -1 };
        let morph = dice.one_of(&[0u32, 100, 127, 128, 129, 400, 30_000, 65_535, 65_535, 65_535]);
        let middle = [dice.from(-240.0, 240.0), dice.from(-10.0, 10.0), dice.from(-240.0, 240.0)];
        let mut far = 0.0f32;
        (page[1], page[3], page[4], page[7], page[8]) = (p as u32, (RUNS as u32) << 16, 64 | (64 + RUNS as u32 * 16) << 16, mover as u32, COPIES);
        for r in 0..RUNS {
            let m = (p + r) % MODELS;
            let gone: f32 = dice.one_of(&[0.0, 36.0, 120.0, 176.0, 400.0, 900.0]);
            // Some leave all at once.
            let thin: f32 = gone * dice.one_of(&[0.5, 0.9, 0.999, 1.0]);
            let first = r * A_RUN;
            let run = p * PAGE + 16 + r * 4;
            page[16 + r * 4..][..4].copy_from_slice(&[m as u32 | (first as u32) << 16, A_RUN as u32, thin.to_bits(), gone.to_bits()]);
            for i in 0..A_RUN {
                let at: [f32; 3] = std::array::from_fn(|k| middle[k] + dice.from(-25.0, 25.0) * if k == 1 { 0.2 } else { 1.0 });
                let size = dice.one_of(&[0x3800u32, 0x3c00, 0x4000]); // 0.5, 1, 2
                let record = 16 + RUNS * 4 + (first + i) * 8;
                let words = [at[0].to_bits(), at[1].to_bits(), at[2].to_bits(), 0, (dice.part() * 65_535.0) as u32 * 65_536, size | size << 16, size, u32::MAX];
                page[record..][..8].copy_from_slice(&words);
                let scale = [0.5, 1.0, 2.0][(size as usize - 0x3800) / 0x400];
                let b = balls[m];
                let off: [f32; 3] = std::array::from_fn(|k| at[k] + b[k] * scale - middle[k]);
                far = far.max(off.iter().map(|x| x * x).sum::<f32>().sqrt() + b[3] * scale);
                spots.push([(p * PAGE + record) as u32, run as u32, (mover == 0) as u32, morph << 16]);
            }
        }
        page[10..14].copy_from_slice(&[middle[0].to_bits(), middle[1].to_bits(), middle[2].to_bits(), (far + 0.01).to_bits()]);
        entries.push([whole_page(p as u32), 0, 0, morph << 16]);
    }
    let pages = card.store(&pages, storage);
    let tables = card.store(&tables, storage);
    let entries = card.store(&entries, storage);
    let everything = card.store(&spots, storage);
    let (mut listed, mut shown) = (0, 0);
    for look in 0..24 {
        let mut frame = FrameRow { counts: [7, PAGES as u32, 2, 0], ..Zeroable::zeroed() };
        frame.cam_cell = [1, -1, 0, 0];
        frame.cam_pos = [dice.from(-200.0, 200.0), dice.from(-5.0, 60.0), dice.from(-200.0, 200.0), 100.0];
        frame.cut = [1.0, 1.0, 1.0, 0.0];
        frame.soft = [1.0, 0.0, 1.0, 0.0];
        // Now and then not all find room, and the distances are shorter.
        frame.right[3] = [1.0, 1.0, 1.3, 1.0, 4.0][look % 5];
        // Where detail is judged from isn't always the camera; and with `View::crowns` trees don't leave.
        if look % 4 == 1 { frame.detail = [15.0, 0.0, -8.0, 0.0] }
        if look % 8 == 2 { frame.detail[3] = 51.0 }
        // 90 degrees each way. What is in view has more than nothing on the inner side of all planes.
        let h = 0.5f32.sqrt();
        let (s, c) = (look as f32 * 0.7).sin_cos();
        let (ahead, right) = ([s, 0.0, -c], [c, 0.0, s]);
        let plane = |side: f32, up: f32| [(ahead[0] + side * right[0]) * h, up * h, (ahead[2] + side * right[2]) * h, 0.0];
        frame.planes = [plane(1.0, 0.0), plane(-1.0, 0.0), plane(0.0, 1.0), plane(0.0, -1.0), [ahead[0], 0.0, ahead[2], -0.1]];
        let frame = card.store(&[frame], uniform);
        let found = card.store(&vec![0u32; ALL * 4], storage);
        let next = card.store(&[0u32; 136], storage);
        let clusters = card.store(&[0u32; 136], storage);
        let (parts, placed) = (card.store(&[0u32; 64], storage), card.store(&[0u32; 64], storage));
        card.run(0, &[(0, &frame), (1, &pages), (3, &entries), (4, &tables), (5, &parts), (6, &placed), (7, &found), (8, &clusters), (9, &next)], (PAGES as u32).div_ceil(64));
        let counts = card.read(&next);
        let many = counts[3];
        assert_eq!(counts[0], many.div_ceil(64), "as many threads as it takes");
        assert_eq!((counts[5], counts[8..72].iter().sum::<u32>()), (0, many), "all are counted by rank, and none is lost");
        let should = drawn(&card, &frame, &pages, &tables, &everything, ALL as u32);
        let does = drawn(&card, &frame, &pages, &tables, &found, many);
        assert_eq!(does.len(), should.len(), "look {look}: {many} listed");
        assert!(does == should, "look {look}: other copies are drawn");
        (listed, shown) = (listed + many as usize, shown + should.len());
    }
    println!("{listed} listed of {}, {shown} drawn", ALL * 24);
    assert!(shown > 5_000, "it says little if nothing shows: {shown}");
    // What rides is listed whatever it looks like: a sixteenth of all, as far as its page shows.
    assert!(listed < shown * 2 + ALL * 24 / 16, "{listed} listed for {shown}");
}
