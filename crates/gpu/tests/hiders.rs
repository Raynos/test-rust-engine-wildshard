//! Which clusters are drawn to hide others, checked on this machine's own card: all while there is room, and else the
//! largest, the same ones in every picture. Without a card the test says so and passes.

use bytemuck::Zeroable;
use gpu::rows::FrameRow;
use wgpu::util::DeviceExt as _;

const PAGE: usize = 4096;
const PAGES: usize = 200;
const EACH: usize = 200;
const ALL: usize = PAGES * EACH;
/// As words: `Hide` in wgsl/cover_steps.wgsl.
const HIDE: usize = 6 + 256;

/// Radius as a share of half the screen's height. A few are too small.
fn size(cluster: usize) -> f32 {
    0.0185 + ((cluster * 7_919) % ALL) as f32 / ALL as f32 * 0.4
}

struct Card {
    device: wgpu::Device,
    queue: wgpu::Queue,
}

impl Card {
    fn new() -> Option<Card> {
        let instance = wgpu::Instance::default();
        let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
        let (device, queue) =
            pollster::block_on(adapter.request_device(&Default::default())).ok()?;
        Some(Card { device, queue })
    }

    fn step(&self, code: String, entry: &str, again: Option<bool>) -> wgpu::ComputePipeline {
        let source = wgpu::ShaderSource::Wgsl(code.into());
        let label = None;
        let module =
            (self.device).create_shader_module(wgpu::ShaderModuleDescriptor { label, source });
        let constants = again.map(|a| [("AGAIN", f64::from(u8::from(a)))]);
        (self.device).create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
            label,
            layout: None,
            module: &module,
            entry_point: Some(entry),
            compilation_options: wgpu::PipelineCompilationOptions {
                constants: constants.as_ref().map_or(&[], |c| c),
                ..Default::default()
            },
            cache: None,
        })
    }

    /// The clusters that are drawn, in order, and `clusters` and `wanted` of `Hide`. The pages come in an order made from `turn`.
    fn hiders(&self, room: usize, turn: usize) -> (Vec<usize>, [u32; 2]) {
        let frame = FrameRow {
            up: [0., 1., 0., 0.],
            forward: [0., 0., -1., 0.1],
            counts: [0, PAGES as u32, 0, 0],
            ..Zeroable::zeroed()
        };
        let mut pages = vec![0u32; PAGE * PAGES];
        for (p, page) in pages.chunks_mut(PAGE).enumerate() {
            page[3] = (EACH as u32) << 16;
            page[4] = 16 * 4;
            for (i, c) in page[16..].chunks_mut(16).take(EACH).enumerate() {
                let radius = size(p * EACH + i) * 20.0;
                c[..4].copy_from_slice(&[0.0, 0.0, -20.0, radius].map(f32::to_bits));
                c[12] = 0xffff << 16;
                c[14] = 32;
            }
        }
        let entries: Vec<[u32; 4]> = (0..PAGES)
            .map(|i| [((i * 37 + turn * 61) % PAGES) as u32 | 0xffff_0000, 0, 0, 0])
            .collect();
        let buffer = |contents: &[u8], usage| {
            (self.device).create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: None,
                contents,
                usage: usage | wgpu::BufferUsages::COPY_SRC,
            })
        };
        let storage = wgpu::BufferUsages::STORAGE;
        let store = |words: &[u32]| buffer(bytemuck::cast_slice(words), storage);
        let frame = buffer(bytemuck::bytes_of(&frame), wgpu::BufferUsages::UNIFORM);
        let (pages, tables) = (store(&pages), store(&vec![0; 12_296 + 16]));
        let entries = store(entries.as_flattened());
        let hiders = store(&vec![0; room * 4]);
        let draw = store(&[0; HIDE]);
        let again = buffer(&[0; 12], storage | wgpu::BufferUsages::INDIRECT);

        let group = |step: &wgpu::ComputePipeline, own: &[(u32, &wgpu::Buffer)]| {
            let entries = own.iter().map(|&(binding, b)| wgpu::BindGroupEntry {
                binding,
                resource: b.as_entire_binding(),
            });
            (self.device).create_bind_group(&wgpu::BindGroupDescriptor {
                label: None,
                layout: &step.get_bind_group_layout(0),
                entries: &entries.collect::<Vec<_>>(),
            })
        };
        let picks = [false, true].map(|again| {
            let step = self.step(gpu::wgsl::cover(), "cover", Some(again));
            let own = [
                (0, &frame),
                (1, &pages),
                (3, &entries),
                (4, &tables),
                (5, &hiders),
                (6, &draw),
            ];
            let group = group(&step, &own);
            (step, group)
        });
        let settle = self.step(gpu::wgsl::cover_room(), "cover_room", None);
        let own = [(0, &frame), (3, &hiders), (4, &draw), (5, &again)];
        let settles = group(&settle, &own);

        let words = room * 4 + HIDE;
        let back = self.device.create_buffer(&wgpu::BufferDescriptor {
            label: None,
            size: words as u64 * 4,
            usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let mut encoder = self.device.create_command_encoder(&Default::default());
        {
            let mut pass = encoder.begin_compute_pass(&Default::default());
            pass.set_pipeline(&picks[0].0);
            pass.set_bind_group(0, &picks[0].1, &[]);
            pass.dispatch_workgroups(PAGES.div_ceil(64) as u32, 1, 1);
            pass.set_pipeline(&settle);
            pass.set_bind_group(0, &settles, &[]);
            pass.dispatch_workgroups(1, 1, 1);
            pass.set_pipeline(&picks[1].0);
            pass.set_bind_group(0, &picks[1].1, &[]);
            pass.dispatch_workgroups_indirect(&again, 0);
        }
        encoder.copy_buffer_to_buffer(&draw, 0, &back, 0, HIDE as u64 * 4);
        encoder.copy_buffer_to_buffer(&hiders, 0, &back, HIDE as u64 * 4, room as u64 * 16);
        self.queue.submit([encoder.finish()]);
        back.slice(..)
            .map_async(wgpu::MapMode::Read, |r| r.expect("map"));
        (self.device)
            .poll(wgpu::PollType::wait_indefinitely())
            .expect("poll");
        let view = back.slice(..).get_mapped_range().expect("mapped");
        let words: Vec<u32> = bytemuck::pod_collect_to_vec(&view[..]);
        let drawn = words[HIDE..].chunks(4).take(words[1] as usize);
        let number = |at: usize| at / PAGE * EACH + (at % PAGE - 16) / 16;
        let mut drawn: Vec<_> = drawn.map(|row| number(row[0] as usize)).collect();
        drawn.sort_unstable();
        (drawn, [words[1], words[4]])
    }
}

#[test]
fn the_largest_hide_and_always_the_same_ones() {
    let Some(card) = Card::new() else {
        eprintln!("no graphics card, so nothing was checked");
        return;
    };
    let large: Vec<usize> = (0..ALL).filter(|&c| size(c) >= 0.02).collect();
    assert!(large.len() < ALL);
    let (all, counts) = card.hiders(ALL, 0);
    assert_eq!(all, large);
    assert_eq!(counts, [large.len() as u32; 2]);

    let room = 9_000;
    let (first, [drawn, wanted]) = card.hiders(room, 0);
    assert_eq!(wanted as usize, large.len());
    assert_eq!(first.len(), drawn as usize);
    assert!(
        first.len() <= room && first.len() > room * 9 / 10,
        "{drawn}"
    );
    let least = first.iter().map(|&c| size(c)).fold(1.0, f32::min);
    let left = (large.iter()).filter(|c| first.binary_search(c).is_err());
    let most = left.map(|&c| size(c)).fold(0.0, f32::max);
    assert!(most <= least, "{most} was left out, and {least} was taken");
    for turn in 1..6 {
        assert_eq!(card.hiders(room, turn).0, first, "turn {turn}");
    }
}
