//! A list draws its clusters in the same order in every picture, however the card's workers happened to list
//! what is seen. On this machine's own card; without one the test says so and passes.

use bytemuck::Zeroable;
use gpu::rows::{
    BUCKETS, FrameRow, InstanceRow, LIST_WORDS, ORDER_CLEARED, PoolSizes, SHEETS, SeenRow,
};
use std::collections::HashMap;
use wgpu::util::DeviceExt as _;

const PAGE: usize = 4096;
/// The first rows are for hidden draws.
const WARM: usize = 8;
/// As in wgsl/cut.wgsl: the words of `Lists`, and the bit of a key.
const SEEN_AT: usize = 256;
const SHEET_COUNT_AT: usize = 260;
const RINGS_AT: usize = 262;
const SHEETS_AT: usize = RINGS_AT + 64;
const STEPS_AT: usize = SHEETS_AT + 4 * SHEETS as usize;
const KEYED: u32 = 0x80_0000;

/// One cluster in view. With `far` it is a blended one near by.
#[derive(Clone, Copy, Debug, PartialEq)]
struct Seen {
    name: u32,
    key: u32,
    list: u32,
    step: u32,
    triangles: u32,
    far: Option<f32>,
}

/// What each list draws, triangle by triangle: the cluster's name and the triangle. And how long each step took,
/// in microseconds, if the card can say so.
struct Drawn {
    lists: Vec<Vec<(u32, u32)>>,
    took: Vec<(&'static str, f64)>,
}

/// `cull` has seen these, in this order. Then come the steps that fill the index buffer.
fn draw(seen: &[Seen], rounds: usize) -> Option<Drawn> {
    let sizes = PoolSizes::LAPTOP;
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let clocks = wgpu::Features::TIMESTAMP_QUERY;
    let timed = rounds > 1 && adapter.features().contains(clocks);
    let (device, queue) = pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor {
        required_features: if timed { clocks } else { Default::default() },
        required_limits: adapter.limits(),
        ..Default::default()
    }))
    .ok()?;
    // A page with one cluster for each number of triangles. The first word of each triangle is its number.
    let mut page = vec![0u32; PAGE];
    page[5] = 2048 * 4;
    for n in 0..=96 {
        page[16 + n * 16 + 11] = (n as u32) << 22;
        page[16 + n * 16 + 12] = (n as u32) << 8;
    }
    for (n, triangle) in page[2048..2048 + 96].iter_mut().enumerate() {
        let n = n as u32 % 64;
        *triangle = n | n << 8 | n << 16;
    }
    let mut words = vec![0u32; LIST_WORDS as usize];
    let mut rows = vec![SeenRow::default(); WARM];
    let mut sheets = 0;
    for s in seen {
        words[s.list as usize] += s.triangles * 3;
        words[STEPS_AT + (s.list * 4 + s.step) as usize] += s.triangles * 3;
        let mut place = KEYED | s.key >> 9;
        if let Some(far) = s.far
            && sheets < SHEETS as usize
        {
            words[RINGS_AT + ((far.sqrt() * 1.6) as usize).min(63)] += 1;
            let sheet = [far.to_bits(), s.key, s.list | s.triangles << 16, u32::MAX];
            words[SHEETS_AT + sheets * 4..][..4].copy_from_slice(&sheet);
            sheets += 1;
            place = sheets as u32;
        }
        rows.push(SeenRow {
            cluster: 16 + s.triangles * 16,
            instance: s.name,
            bits: s.list << 4 | s.step << 12,
            tie: place << 8,
            ..Default::default()
        });
    }
    words[SEEN_AT] = seen.len() as u32;
    words[SHEET_COUNT_AT] = sheets as u32;
    let make = |bytes: &[u8], usage| {
        device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: None,
            contents: bytes,
            usage: usage | wgpu::BufferUsages::COPY_SRC | wgpu::BufferUsages::COPY_DST,
        })
    };
    let store = |words: &[u32]| make(bytemuck::cast_slice(words), wgpu::BufferUsages::STORAGE);
    let empty = |words: u32, usage| {
        device.create_buffer(&wgpu::BufferDescriptor {
            label: None,
            size: words as u64 * 4,
            usage: wgpu::BufferUsages::STORAGE | usage,
            mapped_at_creation: false,
        })
    };
    let (pages, fresh, lists) = (store(&page), store(&words), store(&words));
    let rows = make(bytemuck::cast_slice(&rows), wgpu::BufferUsages::STORAGE);
    // Each stands somewhere else.
    let last = seen.iter().map(|s| s.name).max().unwrap_or(0);
    let copies: Vec<_> = (0..=last)
        .map(|n| InstanceRow {
            transform: std::array::from_fn(|k| {
                if k % 4 == 3 {
                    (n + k as u32) as f32
                } else {
                    0.0
                }
            }),
            ..Zeroable::zeroed()
        })
        .collect();
    let copies = make(bytemuck::cast_slice(&copies), wgpu::BufferUsages::STORAGE);
    let used = seen.iter().map(|s| s.triangles * 3).sum::<u32>();
    let indices = empty(sizes.indices, wgpu::BufferUsages::COPY_SRC);
    let order = empty(ORDER_CLEARED + sizes.seen, wgpu::BufferUsages::COPY_DST);
    let args = store(&vec![0; 256 * 5]);
    // One layer of workgroups: the page writes that once, at the start.
    let mut layers = [0u32; 136];
    layers[2] = 1;
    let next = make(
        bytemuck::cast_slice(&layers),
        wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::INDIRECT,
    );
    // The eye's picture, not the shadow picture: that one has no order.
    let frame = make(
        bytemuck::bytes_of(&FrameRow::zeroed()),
        wgpu::BufferUsages::UNIFORM,
    );
    let [clusters, spots, chores] = [8, 8, 8].map(|n| store(&vec![0; n]));

    let steps = gpu::wgsl::cut_steps(&sizes);
    let work: Vec<(&'static str, Vec<&wgpu::Buffer>)> = vec![
        (
            "share",
            vec![&lists, &args, &next, &clusters, &spots, &chores],
        ),
        ("sheets", vec![&lists, &args]),
        ("order", vec![&lists, &rows, &order]),
        ("sums", vec![&order]),
        ("fill", vec![&lists, &rows, &indices, &order, &copies]),
    ];
    let work: Vec<_> = work
        .into_iter()
        .map(|(name, buffers)| {
            let (entry, code) = steps.iter().find(|s| s.0 == name).unwrap();
            let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
                label: None,
                source: wgpu::ShaderSource::Wgsl(code.clone().into()),
            });
            let pipeline = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
                label: Some(name),
                layout: None,
                module: &module,
                entry_point: Some(entry),
                compilation_options: Default::default(),
                cache: None,
            });
            let mut bound: Vec<_> = (3..).zip(buffers).collect();
            if ["order", "fill"].contains(&name) {
                bound.push((1, &pages));
            }
            if name == "fill" {
                bound.push((0, &frame));
            }
            let entries: Vec<_> = bound
                .iter()
                .map(|(binding, b)| wgpu::BindGroupEntry {
                    binding: *binding,
                    resource: b.as_entire_binding(),
                })
                .collect();
            let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
                label: None,
                layout: &pipeline.get_bind_group_layout(0),
                entries: &entries,
            });
            (name, pipeline, group)
        })
        .collect();
    let marks = timed.then(|| {
        device.create_query_set(&wgpu::QuerySetDescriptor {
            label: None,
            ty: wgpu::QueryType::Timestamp,
            count: 2 * work.len() as u32,
        })
    });
    let read = |from: &wgpu::Buffer, bytes: u64| -> Vec<u8> {
        let back = device.create_buffer(&wgpu::BufferDescriptor {
            label: None,
            size: bytes,
            usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let mut encoder = device.create_command_encoder(&Default::default());
        encoder.copy_buffer_to_buffer(from, 0, &back, 0, bytes);
        queue.submit([encoder.finish()]);
        back.slice(..)
            .map_async(wgpu::MapMode::Read, |r| r.expect("map"));
        device
            .poll(wgpu::PollType::wait_indefinitely())
            .expect("poll");
        back.slice(..).get_mapped_range().expect("mapped").to_vec()
    };
    let mut took = vec![Vec::new(); work.len()];
    for _ in 0..rounds {
        let mut encoder = device.create_command_encoder(&Default::default());
        encoder.copy_buffer_to_buffer(&fresh, 0, &lists, 0, lists.size());
        encoder.clear_buffer(&order, 0, Some(ORDER_CLEARED as u64 * 4));
        for (i, (name, pipeline, group)) in work.iter().enumerate() {
            let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                label: None,
                timestamp_writes: marks.as_ref().map(|q| wgpu::ComputePassTimestampWrites {
                    query_set: q,
                    beginning_of_pass_write_index: Some(2 * i as u32),
                    end_of_pass_write_index: Some(2 * i as u32 + 1),
                }),
            });
            pass.set_pipeline(pipeline);
            pass.set_bind_group(0, group, &[]);
            match *name {
                "sheets" => pass.dispatch_workgroups(SHEETS / 64, 1, 1),
                "order" => pass.dispatch_workgroups_indirect(&next, 16),
                "fill" => pass.dispatch_workgroups_indirect(&next, 0),
                _ => pass.dispatch_workgroups(1, 1, 1),
            }
        }
        let Some(marks) = &marks else {
            queue.submit([encoder.finish()]);
            continue;
        };
        let bytes = 16 * work.len() as u64;
        let said = device.create_buffer(&wgpu::BufferDescriptor {
            label: None,
            size: bytes,
            usage: wgpu::BufferUsages::QUERY_RESOLVE | wgpu::BufferUsages::COPY_SRC,
            mapped_at_creation: false,
        });
        encoder.resolve_query_set(marks, 0..2 * work.len() as u32, &said, 0);
        queue.submit([encoder.finish()]);
        let said: Vec<u64> = bytemuck::pod_collect_to_vec(&read(&said, bytes));
        for (all, mark) in took.iter_mut().zip(said.chunks(2)) {
            all.push(
                (mark[1].wrapping_sub(mark[0])) as f64 * queue.get_timestamp_period() as f64 / 1e3,
            );
        }
    }
    let args: Vec<u32> = bytemuck::pod_collect_to_vec(&read(&args, 256 * 20));
    let indices: Vec<u32> = bytemuck::pod_collect_to_vec(&read(&indices, (used.max(1) as u64) * 4));
    let list = |list: usize| {
        let (count, first) = (args[list * 5] as usize, args[list * 5 + 2] as usize);
        let drawn = indices[first..first + count].chunks(3);
        drawn
            .map(|t| (seen[(t[0] >> 6) as usize - WARM].name, t[0] & 63))
            .collect()
    };
    let took = work.iter().zip(&mut took).filter(|x| !x.1.is_empty());
    Some(Drawn {
        lists: (0..253).map(list).collect(),
        took: took
            .map(|((name, ..), all)| {
                all.sort_by(f64::total_cmp);
                (*name, all[all.len() / 2])
            })
            .collect(),
    })
}

fn random(n: u32) -> u32 {
    let mut h = n.wrapping_mul(0x9e37_79b1);
    h = (h ^ h >> 15).wrapping_mul(0x85eb_ca6b);
    h = (h ^ h >> 13).wrapping_mul(0xc2b2_ae35);
    h ^ h >> 16
}

/// So many clusters, most of them in a few lists. One list is of sheets near by.
fn scene(many: u32) -> Vec<Seen> {
    (0..many)
        .map(|name| {
            let r = random(name + 1);
            let far = r.is_multiple_of(97).then_some((r >> 12) as f32 / 1000.0);
            Seen {
                name,
                // No two alike in the 23 bits that count.
                key: name.wrapping_mul(0x9e37_79b1) << 9,
                // As in the engine, a list has either sheets or none.
                list: if far.is_some() {
                    60
                } else {
                    62 + (r % 38) * (r / 50 % 5)
                },
                step: if far.is_some() { 0 } else { r >> 9 & 3 },
                triangles: 1 + (r >> 20) % 96,
                far,
            }
        })
        .collect()
}

/// The same in another order.
fn mixed(seen: &[Seen], by: u32) -> Vec<Seen> {
    let mut all = seen.to_vec();
    all.sort_by_key(|s| random(s.name ^ by));
    all
}

#[test]
fn every_picture_draws_in_the_same_order() {
    let mut seen = scene(30_000);
    // Many that share their bucket, and none in most others.
    for s in &mut seen[..300] {
        s.far = None;
        (s.key, s.list, s.step) = (0x1234_0000 | s.name << 9, 5, 1);
    }
    // Some that have the same key.
    for s in &mut seen[300..340] {
        (s.far, s.key, s.list, s.step) = (None, 0x7777_0000, 6, 2);
    }
    // More sheets than get a place of their own.
    for s in &mut seen[4000..8000] {
        (s.far, s.list, s.step) = (Some(s.name as f32 * 0.02), 61, 0);
    }
    let Some(first) = draw(&seen, 1) else {
        return eprintln!("no graphics card, so nothing was tested");
    };
    let by_name: HashMap<u32, Seen> = seen.iter().map(|s| (s.name, *s)).collect();
    for (list, drawn) in first.lists.iter().enumerate() {
        // Each cluster whole, all of them, and each once.
        let mut at = 0;
        let mut order = Vec::new();
        while at < drawn.len() {
            let s = by_name[&drawn[at].0];
            assert_eq!(s.list as usize, list);
            let own: Vec<_> = (0..s.triangles).map(|t| (s.name, t % 64)).collect();
            assert_eq!(drawn[at..at + own.len()], own, "list {list}");
            at += own.len();
            order.push(s);
        }
        assert_eq!(
            order.len(),
            seen.iter().filter(|s| s.list as usize == list).count()
        );
        assert!(
            order.windows(2).all(|p| p[0].step <= p[1].step),
            "nearer steps come first"
        );
        if list == 61 {
            let near = &order[order.len() - 1500..];
            assert!(
                near.windows(2).all(|p| p[0].far >= p[1].far),
                "sheets go from far to near"
            );
        }
    }
    for by in [1, 2, 3] {
        let other = draw(&mixed(&seen, by), 1).unwrap();
        for (list, (a, b)) in first.lists.iter().zip(&other.lists).enumerate() {
            assert!(a == b, "list {list} came in another order");
        }
    }
}

#[test]
fn one_and_none_are_drawn_too() {
    let one = Seen {
        name: 0,
        key: u32::MAX,
        list: 252,
        step: 3,
        triangles: 96,
        far: None,
    };
    let Some(drawn) = draw(&[one], 1) else {
        return eprintln!("no graphics card, so nothing was tested");
    };
    assert_eq!(drawn.lists[252].len(), 96);
    assert!(draw(&[], 1).unwrap().lists.iter().all(|l| l.is_empty()));
}

/// More than there are buckets for one each.
#[test]
fn a_full_view_keeps_its_order() {
    let seen = scene(3 * BUCKETS);
    let Some(first) = draw(&seen, 1) else {
        return eprintln!("no graphics card, so nothing was tested");
    };
    let other = draw(&mixed(&seen, 9), 1).unwrap();
    assert!(first.lists == other.lists);
}

/// `cargo test --release -p gpu --test order -- --ignored --nocapture`: what each step takes.
#[test]
#[ignore]
fn how_long_it_takes() {
    for many in [25_000, 71_000, 150_000] {
        let Some(drawn) = draw(&mixed(&scene(many), 5), 60) else {
            return;
        };
        let all: f64 = drawn.took.iter().map(|t| t.1).sum();
        println!("{many} clusters: {all:.0} us, {:.0?}", drawn.took);
    }
}
