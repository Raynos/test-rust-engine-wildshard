//! When a list on the graphics card is full, the furthest things go, checked on this machine's
//! own card. Without one the tests say so and pass.

use bytemuck::Zeroable;
use gpu::rows::{FrameRow, PoolSizes};
use wgpu::util::DeviceExt as _;

const ENTRIES: u32 = 1_000;
const BLOCKS: u32 = 77;
const RANKS: usize = 64;

/// One of the buffers called `Steps` in cut.wgsl.
struct Steps([u32; 136]);

impl Steps {
    fn new(items: u32, lost: u32) -> Self {
        let mut all = [0; 136];
        (all[0], all[1], all[2]) = (items.div_ceil(64), 1, 1);
        (all[3], all[5]) = (items, lost);
        Steps(all)
    }

    /// `each` of rank `rank`, with so many triangles.
    fn wants(mut self, rank: usize, each: u32, triangles: u32) -> Self {
        self.0[8 + rank] = each;
        self.0[8 + RANKS + rank] = triangles;
        self
    }
}

struct After {
    /// The first rank that has to go, or 0.
    end: u32,
    /// Workgroups of the second round: for pages, and for plants.
    again: [u32; 2],
    /// What the second round starts from.
    clusters: u32,
    /// Workgroups that `cull` would get.
    cull: u32,
    /// The first words of the far trees' list: corners of a tree, and how many wear a picture.
    trees: [u32; 2],
}

/// So many trees wear a picture before the step runs.
const TREES: [u32; 2] = [6, 40];

fn crowd(seen: u32, triangles: u32, spots: Steps, chores: Steps, clusters: Steps) -> Option<After> {
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).ok()?;
    let steps = gpu::wgsl::cut_steps(&PoolSizes::LAPTOP);
    let (entry, code) = steps.into_iter().find(|s| s.0 == "crowd").unwrap();
    let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: None,
        source: wgpu::ShaderSource::Wgsl(code.into()),
    });
    let pipeline = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
        label: None,
        layout: None,
        module: &module,
        entry_point: Some(entry),
        compilation_options: Default::default(),
        cache: None,
    });
    let frame = FrameRow {
        counts: [1, ENTRIES, 0, BLOCKS],
        ..Zeroable::zeroed()
    };
    let mut lists = [0u32; gpu::rows::LIST_WORDS as usize];
    lists[3] = triangles * 3;
    lists[256] = seen;
    let buffer = |contents: &[u8], usage| {
        device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: None,
            contents,
            usage: usage | wgpu::BufferUsages::COPY_SRC,
        })
    };
    let store = |words: &[u32]| {
        buffer(
            bytemuck::cast_slice(words),
            wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC,
        )
    };
    let frame = buffer(bytemuck::bytes_of(&frame), wgpu::BufferUsages::UNIFORM);
    let own = [
        store(&lists),
        store(&[9; 8]),
        store(&spots.0),
        store(&chores.0),
        store(&clusters.0),
        store(&TREES),
    ];
    let all = [(&frame, 0)].into_iter().chain(own.iter().zip(3..));
    let entries = all.map(|(b, binding)| wgpu::BindGroupEntry {
        binding,
        resource: b.as_entire_binding(),
    });
    let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: None,
        layout: &pipeline.get_bind_group_layout(0),
        entries: &entries.collect::<Vec<_>>(),
    });
    let back = device.create_buffer(&wgpu::BufferDescriptor {
        label: None,
        size: 3 * 32 + 8,
        usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    let mut encoder = device.create_command_encoder(&Default::default());
    {
        let mut pass = encoder.begin_compute_pass(&Default::default());
        pass.set_pipeline(&pipeline);
        pass.set_bind_group(0, &group, &[]);
        pass.dispatch_workgroups(1, 1, 1);
    }
    for (i, b) in [&own[1], &own[2], &own[4]].into_iter().enumerate() {
        encoder.copy_buffer_to_buffer(b, 0, &back, i as u64 * 32, 32);
    }
    encoder.copy_buffer_to_buffer(&own[5], 0, &back, 3 * 32, 8);
    queue.submit([encoder.finish()]);
    back.slice(..)
        .map_async(wgpu::MapMode::Read, |r| r.expect("map"));
    device
        .poll(wgpu::PollType::wait_indefinitely())
        .expect("poll");
    let view = back.slice(..).get_mapped_range().expect("mapped");
    let words: Vec<u32> = bytemuck::pod_collect_to_vec(&view[..]);
    Some(After {
        end: words[8 + 6],
        again: [words[0], words[4]],
        clusters: words[16 + 3],
        cull: words[16],
        trees: [words[24], words[25]],
    })
}

#[test]
fn a_frame_that_fits_is_left_alone() {
    let clusters = Steps::new(200_000, 0).wants(0, 200_000, 9_000_000);
    let Some(after) = crowd(
        150_000,
        6_000_000,
        Steps::new(9, 0),
        Steps::new(9, 0),
        clusters,
    ) else {
        return eprintln!("no graphics card, so nothing was tested");
    };
    assert_eq!((after.end, after.again), (0, [0, 0]));
    // `share` still needs the count, and nothing is culled twice.
    assert_eq!((after.clusters, after.cull), (200_000, 0));
    assert_eq!(after.trees, TREES);
}

#[test]
fn the_furthest_go_first() {
    // Land, its copies, land further off and its copies: the last of them don't fit.
    let clusters = Steps::new(400_000, 6_784)
        .wants(0, 90_000, 4_000_000)
        .wants(1, 60_000, 2_000_000)
        .wants(14, 70_000, 1_000_000)
        .wants(15, 180_000, 4_000_000);
    let Some(after) = crowd(
        200_000,
        5_000_000,
        Steps::new(9, 0),
        Steps::new(9, 0),
        clusters,
    ) else {
        return;
    };
    assert_eq!(after.end, 15);
    assert_eq!(
        after.again,
        [ENTRIES.div_ceil(64), BLOCKS],
        "all steps run again"
    );
    assert_eq!((after.clusters, after.cull), (0, 0), "from empty lists");
    assert_eq!(after.trees, [6, 0], "no tree of the first round");
}

#[test]
fn too_many_triangles_count_as_well_and_the_nearest_ground_always_stays() {
    // 14 million triangles where 13.5 fit.
    let clusters = Steps::new(200_000, 0)
        .wants(0, 100_000, 7_000_000)
        .wants(2, 100_000, 7_000_000);
    let Some(after) = crowd(
        200_000,
        14_000_000,
        Steps::new(9, 0),
        Steps::new(9, 0),
        clusters,
    ) else {
        return;
    };
    assert_eq!(after.end, 2);
    // Even if that alone is too much.
    let clusters = Steps::new(400_000, 6_784).wants(0, 400_000, 7_000_000);
    let few = || Steps::new(9, 0);
    let after = crowd(200_000, 5_000_000, few(), few(), clusters).unwrap();
    assert_eq!(after.end, 1);
}

#[test]
fn a_full_list_of_copies_hides_how_many_clusters_there_would_be() {
    // Half of the copies were never looked at, so rank 3 wants twice what it could say.
    let spots = Steps::new(PoolSizes::LAPTOP.spots * 2, PoolSizes::LAPTOP.spots)
        .wants(1, 60_000, 0)
        .wants(3, 60_000, 0)
        .wants(5, 142_144, 0);
    let clusters = Steps::new(345_000, 0)
        .wants(0, 90_000, 1_000_000)
        .wants(1, 60_000, 1_000_000)
        .wants(3, 90_000, 1_000_000)
        .wants(5, 105_000, 1_000_000);
    let Some(after) = crowd(200_000, 4_000_000, spots, Steps::new(9, 0), clusters) else {
        return;
    };
    assert_eq!(after.end, 3);
}
