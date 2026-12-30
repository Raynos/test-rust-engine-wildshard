//! When a list on the graphics card is full, the furthest things go, checked on this machine's
//! own card. Without one the tests say so and pass.

use bytemuck::Zeroable;
use gpu::rows::{FrameRow, PoolSizes, Trials};

/// Triangles that the short list of these tests holds.
const LEAN_ALL: u32 = 850_000;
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

    /// So many trees that look as large as rank `2 * rank + 1` says.
    fn trees(mut self, rank: usize, many: u32) -> Self {
        self.0[8 + RANKS + rank] = many;
        self
    }
}

struct After {
    /// The first rank that has to go, or 0.
    end: u32,
    /// How many ranks from there on still come, in their coarsest shape.
    coarse: u32,
    /// Workgroups of the second round: for pages, and for plants.
    again: [u32; 2],
    /// What the second round starts from.
    clusters: u32,
    /// Workgroups that `cull` would get.
    cull: u32,
}

fn crowd(seen: u32, triangles: u32, spots: Steps, chores: Steps, clusters: Steps) -> Option<After> {
    crowd_of(&PoolSizes::LAPTOP, seen, [triangles, 0], spots, chores, clusters)
}

/// `copies`: so many of the triangles are theirs, which only a lean computer counts.
fn crowd_of(sizes: &PoolSizes, seen: u32, [triangles, copies]: [u32; 2], spots: Steps, chores: Steps, clusters: Steps) -> Option<After> {
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).ok()?;
    let steps = gpu::wgsl::cut_steps(sizes);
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
        screen: [3456.0, 2234.0, 0.0, 0.0],
        up: [0.0, 0.5774, 0.0, 0.0],
        ..Zeroable::zeroed()
    };
    let mut lists = [0u32; gpu::rows::LIST_WORDS as usize];
    lists[3] = triangles * 3;
    lists[256] = seen;
    lists[263 + 64 + 4 * gpu::rows::SHEETS as usize + 1022] = copies;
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
        size: 3 * 32,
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
        coarse: words[8 + 4],
        again: [words[0], words[4]],
        clusters: words[16 + 3],
        cull: words[16],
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
fn a_lean_computer_draws_far_copies_coarser_before_it_leaves_them_out() {
    let trials = Trials { lean: true, tight: true, most: LEAN_ALL / 1_000, ..Default::default() };
    let lean = PoolSizes { trials, ..PoolSizes::LAPTOP }.lean();
    let few = || Steps::new(9, 0);
    // One zone's land and its copies, near ones and far ones: more than there is room for.
    let clusters = |lost| Steps::new(20_000, lost).wants(0, 4_000, 200_000).wants(5, 6_000, 300_000).wants(9, 10_000, 500_000);
    let all = |copies| [LEAN_ALL + 150_000, copies];
    // How many ranks still come, whether all land stays, and up to which rank crowns are never a box. What is over 6.4 dots, up to 48, always comes.
    let comes = |after: &After| (after.end, after.coarse & 255, after.coarse >> 8 & 1, after.coarse >> 9);
    let Some(after) = crowd_of(&lean, 20_000, all(800_000), few(), few(), clusters(0)) else {
        return;
    };
    // The near copies stay whole, and those after them come in a coarser shape.
    assert_eq!(comes(&after), (9, 48 - 9, 1, 48));
    // Small crowns without a box only as far as there is room, the largest first.
    let trees = few().trees(5, 300).trees(16, 2_000);
    let after = crowd_of(&lean, 20_000, all(800_000), few(), trees, clusters(0)).unwrap();
    assert_eq!(comes(&after), (5, 48 - 5, 1, 32));
    // Large ones out of all the room there is: others get less.
    let trees = few().trees(5, 300).trees(8, 1_000);
    let after = crowd_of(&lean, 20_000, all(800_000), few(), trees, clusters(0)).unwrap();
    assert_eq!(comes(&after), (5, 48 - 5, 1, 28));
    // But not more than that, or the list would be full before the nearest are in it, and their crowns would be torn.
    let trees = few().trees(5, 300).trees(8, 2_000);
    let after = crowd_of(&lean, 20_000, all(800_000), few(), trees, clusters(0)).unwrap();
    assert_eq!(comes(&after), (5, 48 - 5, 1, 16));
    // Land far away comes before copies near by. As it was, that zone fell back to its far shape.
    let far = Steps::new(20_000, 0).wants(0, 4_000, 200_000).wants(5, 6_000, 500_000).wants(26, 10_000, 300_000);
    let after = crowd_of(&lean, 20_000, all(500_000), few(), few(), far).unwrap();
    assert_eq!(comes(&after), (5, 48 - 5, 1, 48));
    // Land that is too much by itself goes from the far end on, as ever.
    let land = Steps::new(20_000, 0).wants(0, 4_000, 500_000).wants(26, 16_000, 900_000);
    let after = crowd_of(&lean, 20_000, [LEAN_ALL + 400_000, 0], few(), few(), land).unwrap();
    assert_eq!(comes(&after), (26, 48 - 26, 0, 48));
    // A list of clusters that was full has room for coarse ones too.
    let after = crowd_of(&lean, 20_000, all(800_000), few(), few(), clusters(7)).unwrap();
    assert_eq!(comes(&after), (9, 48 - 9, 1, 48));
    // One of parts is as full with coarse ones, so there they go. The land stays then too.
    let after = crowd_of(&lean, 20_000, all(800_000), few(), Steps::new(9, 7), clusters(0)).unwrap();
    assert_eq!(comes(&after), (9, 0, 1, 48));
    // And a picture that fits is left alone.
    let after = crowd_of(&lean, 20_000, [500_000, 300_000], few(), few(), clusters(0)).unwrap();
    assert_eq!((after.end, after.again), (0, [0, 0]));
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
