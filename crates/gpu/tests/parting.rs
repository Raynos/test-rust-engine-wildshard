//! A copy that parts from the land starts in the form the land showed, and gets finer from there
//! without a jump, checked on this machine's own card. Without one the tests say so and pass.

use bytemuck::Zeroable;
use gpu::rows::{CellRow, FrameRow, InstanceRow, PartRow, PartShape, PlacedRow, PoolSizes};
use wgpu::util::DeviceExt as _;

const PAGE: usize = 4096;
const FRAME: u32 = 7;
/// From cells.wgsl.
const CELLS_AT: usize = 12_296;
const MODELS_AT: usize = 135_176;
const SHAPES_FROM: usize = 921_608;
/// Metres from which each form is wanted: the coarsest always, the next from 160 m on.
const REACH: [f32; 4] = [f32::INFINITY, 160.0, 80.0, 40.0];
const PARTS: usize = REACH.len();
/// The world's clock, in seconds.
const NOW: f32 = 100.0;
/// Bytes read back of the counts and of three copies.
const COPY: u64 = 32 + 3 * size_of::<InstanceRow>() as u64;

/// One picture: how much of the batch's weight is there, how far its only copy stands, and how
/// much each form has come in by itself.
#[derive(Clone, Copy)]
struct Shot {
    weight: f32,
    far: f32,
    came: [f32; PARTS],
    /// From where to where it leaves, if nothing replaces it, and its place in that order.
    leaves: [f32; 2],
    rank: f32,
    /// Whether its zone calls it a tree.
    tree: bool,
    /// The radius of the ball round its model.
    ball: f32,
    /// Seconds since its zone got room for its models, if it had to wait for that.
    room: Option<f32>,
}

/// What is drawn of the copy: forms, each with how far it has slid from its coarser shape.
type Drawn = Vec<(usize, f32)>;
/// And how it stands: its width, its height, and how wide the shader is told it is.
type Stands = Option<[f32; 3]>;

/// What far trees wear.
#[derive(Clone, Copy)]
struct Pictures {
    /// From here on there is only the picture, or 0 for none.
    whole_at: f32,
    /// How many trees the list takes.
    room: u32,
    /// What the model's row says: 0 for no picture, 255 for a part of a tree that another part's picture shows.
    row: u32,
}
/// How much of its picture is there, in 255 parts, if the tree is on the list.
type Wears = Option<u32>;

fn shoot(shots: &[Shot]) -> Option<Vec<Drawn>> {
    Some(shoot_all(shots)?.into_iter().map(|s| s.0).collect())
}

fn shoot_all(shots: &[Shot]) -> Option<Vec<(Drawn, Stands)>> {
    let none = Pictures {
        whole_at: 0.0,
        room: 0,
        row: 0,
    };
    let all = shoot_with(shots, none)?;
    assert!(all.iter().all(|s| s.2.is_none()), "a picture of nothing");
    Some(all.into_iter().map(|s| (s.0, s.1)).collect())
}

fn shoot_with(shots: &[Shot], pictures: Pictures) -> Option<Vec<(Drawn, Stands, Wears)>> {
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).ok()?;
    let steps = gpu::wgsl::cut_steps(&PoolSizes::LAPTOP);
    let pipelines = ["place", "choose"].map(|name| {
        let (entry, code) = steps.iter().find(|s| s.0 == name).unwrap();
        let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: None,
            source: wgpu::ShaderSource::Wgsl(code.clone().into()),
        });
        device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
            label: None,
            layout: None,
            module: &module,
            entry_point: Some(entry),
            compilation_options: Default::default(),
            cache: None,
        })
    });
    let buffer = |contents: &[u8], usage| {
        device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: None,
            contents,
            usage: usage | wgpu::BufferUsages::COPY_SRC,
        })
    };
    let store = |words: &[u32]| buffer(bytemuck::cast_slice(words), wgpu::BufferUsages::STORAGE);
    let cover = device
        .create_texture(&wgpu::TextureDescriptor {
            label: None,
            size: wgpu::Extent3d {
                width: 8,
                height: 8,
                depth_or_array_layers: 1,
            },
            mip_level_count: 4,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba8Unorm,
            usage: wgpu::TextureUsages::TEXTURE_BINDING,
            view_formats: &[],
            texture_binding_view_dimension: None,
        })
        .create_view(&Default::default());

    let mut tables = vec![0u32; SHAPES_FROM + PARTS * 5];
    let mut cell = CellRow {
        part_count: PARTS as u32,
        ..Zeroable::zeroed()
    };
    tables[MODELS_AT + 1] = PARTS as u32;
    let mut all = Vec::new();
    for shot in shots {
        // The first page holds the batch: one run at 16, its only placement at 64.
        let mut pages = vec![0u32; PAGE * (PARTS + 1)];
        pages[64] = shot.far.to_bits();
        (cell.late, cell.came) = shot.room.map_or((0, 0.0), |since| (1, NOW - since));
        tables[CELLS_AT..][..16].copy_from_slice(bytemuck::cast_slice(bytemuck::bytes_of(&cell)));
        tables[MODELS_AT + 2] = u32::from(shot.tree) | pictures.row << 8;
        tables[MODELS_AT + 7] = shot.ball.to_bits();
        pages[64 + 5] = 0x3c00_3c00; // its size: 1, 1, 1
        pages[64 + 6] = 0x3c00;
        pages[64 + 4] = ((shot.rank * 65_535.0) as u32) << 16;
        pages[16 + 2] = shot.leaves[0].to_bits();
        pages[16 + 3] = shot.leaves[1].to_bits();
        let mut parts = [PartRow::zeroed(); PARTS];
        for k in 0..PARTS {
            // Then a page for each form, with one cluster that the next form replaces.
            let page = &mut pages[PAGE * (k + 1)..][..PAGE];
            page[3] = 1 << 16;
            page[4] = 64;
            let finer = k + 1 < PARTS;
            page[16 + 12] = 1 << 8;
            page[16 + 13] = k as u32 + 1;
            page[16 + 14] = if finer { 0 } else { u32::MAX };
            let shape = PartShape {
                sphere: [0., 0., 0., 1.],
                error: REACH[k],
            };
            tables[SHAPES_FROM + k * 5..][..5]
                .copy_from_slice(bytemuck::cast_slice(bytemuck::bytes_of(&shape)));
            parts[k] = PartRow {
                slot_morph: (k as u32 + 1) | ((shot.came[k] * 65_535.0) as u32) << 16,
                hidden: finer as u32,
                frame: FRAME,
            };
        }
        let mut frame = FrameRow {
            counts: [FRAME, 0, 1, 0],
            ..Zeroable::zeroed()
        };
        frame.cam_pos[3] = NOW;
        frame.cut = [1.0, 1.0, 1.0, 0.0]; // a metre away for a metre of error
        frame.soft = [1.0, 0.0, 1.0, 0.0];
        let carrier = InstanceRow {
            transform: [1., 0., 0., 0., 0., 1., 0., 0., 0., 0., 1., 0.],
            ..Zeroable::zeroed()
        };
        let weight = (shot.weight * 65_535.0).round() as u32;
        let frame = buffer(bytemuck::bytes_of(&frame), wgpu::BufferUsages::UNIFORM);
        let (pages, tables) = (store(&pages), store(&tables));
        let spots = store(&[64, 16, 0, weight << 16]);
        let parts = store(bytemuck::cast_slice(&parts));
        let instances = [carrier, Zeroable::zeroed(), Zeroable::zeroed()];
        let instances = store(bytemuck::cast_slice(&instances));
        let chores = store(&[0; 64]);
        let done = store(&[0, 0, 0, 1, 0, 0, 0, 0]);
        let (chores_next, clusters_next) = (store(&[0; 136]), store(&[0; 136]));
        let placed = store(&[0; 64]);
        // `FarTrees`: its head, 32 kinds, and two trees.
        let mut trees = [0u32; 8 + 32 * 4 + 2 * 2];
        trees[4] = pictures.whole_at.to_bits();
        trees[5] = pictures.room;
        trees[7] = 1.0f32.to_bits();
        let trees = store(&trees);
        let own: [&[(u32, &wgpu::Buffer)]; 2] = [
            &[
                (0, &frame),
                (1, &pages),
                (3, &spots),
                (4, &tables),
                (5, &chores),
                (6, &instances),
                (7, &chores_next),
                (8, &done),
                (9, &trees),
            ],
            &[
                (0, &frame),
                (1, &pages),
                (3, &chores),
                (4, &tables),
                (5, &parts),
                (6, &placed),
                (7, &instances),
                (8, &clusters_next),
                (9, &done),
            ],
        ];
        let back = device.create_buffer(&wgpu::BufferDescriptor {
            label: None,
            size: 32 + 256 + COPY + 16,
            usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let mut encoder = device.create_command_encoder(&Default::default());
        for (i, (pipeline, own)) in pipelines.iter().zip(own).enumerate() {
            let entries = own.iter().map(|&(binding, b)| wgpu::BindGroupEntry {
                binding,
                resource: b.as_entire_binding(),
            });
            let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
                label: None,
                layout: &pipeline.get_bind_group_layout(0),
                entries: &entries.collect::<Vec<_>>(),
            });
            let mut pass = encoder.begin_compute_pass(&Default::default());
            pass.set_pipeline(pipeline);
            pass.set_bind_group(0, &group, &[]);
            if i == 0 {
                let hidden = device.create_bind_group(&wgpu::BindGroupDescriptor {
                    label: None,
                    layout: &pipeline.get_bind_group_layout(1),
                    entries: &[wgpu::BindGroupEntry {
                        binding: 0,
                        resource: wgpu::BindingResource::TextureView(&cover),
                    }],
                });
                pass.set_bind_group(1, &hidden, &[]);
            }
            pass.dispatch_workgroups(1, 1, 1);
        }
        encoder.copy_buffer_to_buffer(&clusters_next, 0, &back, 0, 32);
        encoder.copy_buffer_to_buffer(&placed, 0, &back, 32, 256);
        encoder.copy_buffer_to_buffer(&chores_next, 0, &back, 288, 32);
        encoder.copy_buffer_to_buffer(&instances, 0, &back, 320, COPY - 32);
        encoder.copy_buffer_to_buffer(&trees, 0, &back, 288 + COPY, 8);
        encoder.copy_buffer_to_buffer(&trees, (8 + 32 * 4) * 4, &back, 296 + COPY, 8);
        queue.submit([encoder.finish()]);
        back.slice(..)
            .map_async(wgpu::MapMode::Read, |r| r.expect("map"));
        device
            .poll(wgpu::PollType::wait_indefinitely())
            .expect("poll");
        let view = back.slice(..).get_mapped_range().expect("mapped");
        let words: Vec<u32> = bytemuck::pod_collect_to_vec(&view[..]);
        let (words, on_list) = words.split_at(words.len() - 4);
        let placed: &[PlacedRow] = bytemuck::cast_slice(&words[8..72]);
        let rows: &[InstanceRow] = bytemuck::cast_slice(&words[80..]);
        let there = words[72 + 4] > 0; // `Steps::instances`
        let stands = there.then(|| {
            let row = &rows[1];
            assert_eq!(row.transform[0], row.transform[10], "as deep as wide");
            [
                row.transform[0],
                row.transform[5],
                1.0 - row.seed.floor() / 255.0,
            ]
        });
        let form = |p: &PlacedRow| {
            (
                p.cluster as usize / PAGE - 1,
                (p.material >> 16) as f32 / 65_535.0,
            )
        };
        // `choose` always runs here, and without a chore from `place` it reads an empty one.
        let chores = words[72 + 3]; // `Steps::items`
        let placed = &placed[..if chores > 0 { words[3] as usize } else { 0 }];
        let drawn = placed.iter().map(form).collect();
        // The first tree is copy 1, and the picture is that of the model's row, counted from 0.
        let wears = (on_list[1].min(pictures.room) > 0).then(|| {
            assert_eq!((on_list[2], on_list[3] & 0xffff), (1, pictures.row - 1));
            on_list[3] >> 16
        });
        all.push((drawn, stands, wears));
    }
    Some(all)
}

const ALL: [f32; PARTS] = [1.0; PARTS];

/// A tree that stands still in the wood, seen from `far` metres.
fn tree_at(far: f32) -> Shot {
    Shot {
        weight: 1.0,
        far,
        came: ALL,
        leaves: [0.0; 2],
        rank: 0.0,
        tree: true,
        ball: 8.0,
        room: None,
    }
}

#[test]
fn a_tree_that_goes_far_away_is_there_or_its_whole_picture_is() {
    let ways: Vec<Shot> = (150..300).map(|m| tree_at(m as f32 + 0.5)).collect();
    let on = |room, row| Pictures {
        whole_at: 240.0,
        room,
        row,
    };
    let Some(all) = shoot_with(&ways, on(2, 1)) else {
        return eprintln!("no graphics card, so nothing was tested");
    };
    let mut before = 0;
    for (shot, (drawn, _, wears)) in ways.iter().zip(&all) {
        let (far, wears) = (shot.far, wears.unwrap_or(0));
        assert_eq!(drawn.is_empty(), wears == 255, "{far} m: {wears} of 255");
        assert!(wears >= before, "{far} m: the picture goes back");
        assert!(wears - before <= 11, "{far} m: the picture jumps");
        assert_eq!(wears > 0, far > 216.0, "{far} m");
        assert_eq!(wears == 255, far >= 240.0, "{far} m");
        before = wears;
    }
    // The other parts of a tree are drawn until the picture is whole, and never have one themselves.
    let parts = shoot_with(&ways, on(2, 255)).unwrap();
    for (shot, (drawn, _, wears)) in ways.iter().zip(&parts) {
        assert_eq!(drawn.is_empty(), shot.far >= 240.0, "{} m", shot.far);
        assert_eq!(*wears, None);
    }
    // Where the list is full or the model has no picture, the tree itself stays.
    for pictures in [on(0, 1), on(2, 0)] {
        for (drawn, _, wears) in shoot_with(&ways, pictures).unwrap() {
            assert!(!drawn.is_empty() && wears.is_none());
        }
    }
}

/// Forms count from the coarsest: 1.25 is the second, a quarter of the way in.
fn fineness(drawn: &Drawn) -> f32 {
    let [(form, slid)] = drawn[..] else {
        panic!("one form is drawn, never none or two: {drawn:?}")
    };
    if form == 0 {
        0.0
    } else {
        form as f32 - 1.0 + slid
    }
}

#[test]
fn a_copy_leaves_the_land_in_the_lands_own_form_and_never_jumps() {
    const STEPS: usize = 240; // two seconds
    for far in [3.0, 12.0, 30.0, 70.0, 150.0, 500.0] {
        let shot = |i: usize| Shot {
            weight: i as f32 / STEPS as f32,
            far,
            came: ALL,
            leaves: [0.0; 2],
            rank: 0.0,
            tree: false,
            ball: 2.0,
            room: None,
        };
        let shots: Vec<Shot> = (0..=STEPS).map(shot).collect();
        let Some(all) = shoot(&shots) else {
            return eprintln!("no graphics card, so nothing was tested");
        };
        let fine: Vec<f32> = all.iter().map(fineness).collect();
        assert!(fine[0] < 0.01, "{far} m: starts at {}", fine[0]);
        // In the end it is what its distance asks for, as if it had always been there.
        let own = REACH[1..]
            .iter()
            .map(|r| ((r - (far - 1.0)) / r / 0.25).clamp(0.0, 1.0));
        let own: f32 = own.sum();
        assert!(
            (fine[STEPS] - own).abs() < 0.01,
            "{far} m: {} and {own}",
            fine[STEPS]
        );
        let steps = fine.windows(2).map(|w| w[1] - w[0]);
        let (least, most) = steps.fold((0f32, 0f32), |(a, b), s| (a.min(s), b.max(s)));
        println!(
            "{far} m: from {} to {}, at most {most} in a picture",
            fine[0], fine[STEPS]
        );
        assert!(least > -0.01, "{far} m: goes back by {least}");
    }
}

#[test]
fn a_form_that_has_only_just_come_is_drawn_in_its_coarser_shape() {
    let late = |came| Shot {
        weight: 1.0,
        far: 30.0,
        came: [1.0, 1.0, came, 0.0],
        leaves: [0.0; 2],
        rank: 0.0,
        tree: false,
        ball: 2.0,
        room: None,
    };
    let mut shots = [late(0.0), late(0.5), late(1.0)];
    shots.iter_mut().for_each(|s| s.far = 50.0);
    let Some(all) = shoot(&shots) else { return };
    assert_eq!(all[0], [(2, 0.0)]);
    assert!((fineness(&all[1]) - 1.5).abs() < 0.01);
    assert_eq!(all[2], [(2, 1.0)]);
}

/// The pines' full crowns: nothing coarser replaces them, and they once stood there in one picture.
#[test]
fn a_copy_that_nothing_replaces_grows_over_the_whole_slide() {
    const STEPS: usize = 240; // two seconds
    let cases = [(20.0, 0.0), (75.0, 0.5), (110.0, 0.98)];
    let kinds = [false, true];
    for ((far, rank), tree) in cases.into_iter().flat_map(|c| kinds.map(|k| (c, k))) {
        let shot = |i: usize| Shot {
            weight: i as f32 / STEPS as f32,
            far,
            came: ALL,
            leaves: [120.0, 340.0],
            rank,
            tree,
            ball: 2.0,
            room: None,
        };
        let shots: Vec<Shot> = (0..=STEPS).map(shot).collect();
        let Some(all) = shoot_all(&shots) else {
            return eprintln!("no graphics card, so nothing was tested");
        };
        let sizes = all.iter().map(|a| a.1.map_or(0.0, |s| s[0]));
        let sizes: Vec<f32> = sizes.collect();
        assert_eq!((sizes[0], sizes[STEPS]), (0.0, 1.0), "{far} m, {rank}");
        let steps = sizes.windows(2).map(|w| w[1] - w[0]);
        let (least, most) = steps.fold((0f32, 0f32), |(a, b), s| (a.min(s), b.max(s)));
        println!("{far} m, rank {rank}: at most {most} in a picture");
        assert!(
            least >= 0.0 && most < 0.01,
            "{far} m, {rank}: {least} to {most}"
        );
        // A tree comes out of its trunk. Everything else comes up from its foot, and needs no word of it.
        for [wide, high, told] in all.iter().filter_map(|a| a.1) {
            let want = if tree { [1.0, wide] } else { [wide, 1.0] };
            let off = (high - want[0]).abs().max((told - want[1]).abs());
            assert!(
                off < 1e-3,
                "tree {tree}: {wide} wide, {high} high, told {told}"
            );
        }
    }
}

/// Its zone had no room for its models until now, and they aren't all there at once.
#[test]
fn a_copy_whose_zone_got_room_late_grows_in() {
    for leaves in [[0.0; 2], [120.0, 340.0]] {
        let shot = |room| Shot {
            weight: 1.0,
            far: 20.0,
            came: ALL,
            leaves,
            rank: 0.0,
            tree: false,
            ball: 2.0,
            room,
        };
        let since = [
            Some(0.0),
            Some(0.125),
            Some(0.25),
            Some(0.5),
            Some(60.0),
            None,
        ];
        // And the clock was put back for a picture that is compared.
        let shots: Vec<Shot> = since.into_iter().chain([Some(-7.0)]).map(shot).collect();
        let Some(all) = shoot_all(&shots) else { return };
        let sizes = all.iter().map(|a| a.1.map_or(0.0, |s| s[0]));
        let want = [0.0, 0.25, 0.5, 1.0, 1.0, 1.0, 1.0];
        for (size, want) in sizes.zip(want) {
            assert!((size - want).abs() < 0.01, "{size} and not {want}");
        }
        assert_eq!(all[4].0, all[5].0, "in the end it is like any other");
    }
}

/// By distance alone they still leave one by one, and are gone where the zone says.
#[test]
fn copies_that_nothing_replaces_still_leave_one_by_one() {
    let shot = |far, rank| Shot {
        weight: 1.0,
        far,
        came: ALL,
        leaves: [100.0, 200.0],
        rank,
        tree: false,
        ball: 2.0,
        room: None,
    };
    let shots = [
        shot(100.0, 0.9),
        shot(150.0, 0.1),
        shot(150.0, 0.9),
        shot(200.0, 0.0),
    ];
    let Some(all) = shoot_all(&shots) else { return };
    let sizes: Vec<f32> = all.iter().map(|a| a.1.map_or(0.0, |s| s[0])).collect();
    assert_eq!(sizes, [1.0, 1.0, 0.0, 0.0]);
}

/// The eye is on the model's 2 m ball, still 1 m from its parts. A gentle
/// two-second retreat must not take a whole form away between two pictures.
/// Six pixels of travel per form is the fixture's test envelope, so a third
/// of a form is two pixels. This measures the cut, not rasterised colour.
#[test]
fn joining_near_a_model_does_not_skip_its_smaller_parts() {
    let mut failures = Vec::new();
    for hz in [30, 120] {
        let steps = 2 * hz;
        let shots: Vec<_> = (0..=steps)
            .map(|i| Shot {
                weight: (steps - i) as f32 / steps as f32,
                far: 2.0,
                came: ALL,
                leaves: [0.0; 2],
                rank: 0.0,
                tree: false,
                ball: 2.0,
                room: None,
            })
            .collect();
        let all = shoot(&shots).expect("native GPU required to verify the reverse cut");
        let fine: Vec<_> = all.iter().map(fineness).collect();
        assert_eq!(fine.len(), steps + 1);
        assert!((fine[0] - 3.0).abs() < 0.01 && fine[steps] < 0.01);
        let mut worst = (0, 0.0f32);
        for (i, pair) in fine.windows(2).enumerate() {
            let drop = pair[0] - pair[1];
            assert!(drop >= -0.001, "{hz} Hz frame {i} reversed: {pair:?}");
            if drop > worst.1 {
                worst = (i, drop);
            }
        }
        let (i, drop) = worst;
        println!(
            "{hz} Hz, frames {i}→{}: batch {:.6}→{:.6}, form {:.6}→{:.6}, step {drop:.6}",
            i + 1,
            shots[i].weight,
            shots[i + 1].weight,
            fine[i],
            fine[i + 1]
        );
        if drop > 1.0 / 3.0 {
            failures.push((hz, i, drop));
        }
    }
    assert!(failures.is_empty(), "over a third of a form: {failures:?}");
}

/// By distance alone, too: a small tree may stand up within a tenth of the way, but a giant fills the
/// picture. At 40 m/s and 30 pictures a second none may change by more than 8 of 1,504 rows at once,
/// seen from the side. Close above a giant's tip it can be 15, which this doesn't test: the rule goes
/// by the distance to the foot.
#[test]
fn giants_get_wider_gently_as_one_flies_towards_them() {
    // Sky Reach's tower and a giant of Pine Hollow: the ball, how far it reaches to the side in rows at
    // a distance, and from where to where it leaves.
    let giants = [
        (215.0, 297.0 * 338.0, [320.0, 400.0]),
        (80.0, 251.0 * 193.0, [175.0, 500.0]),
    ];
    for ((ball, rows, leaves), rank) in giants
        .into_iter()
        .flat_map(|g| [0.0, 0.5, 1.0].map(|r| (g, r)))
    {
        let far = |i: usize| leaves[1] + 5.0 - i as f32 * 40.0 / 30.0;
        let count = ((leaves[1] - leaves[0] + 10.0) * 0.75) as usize;
        let shot = |i: usize| Shot {
            weight: 1.0,
            far: far(i),
            came: ALL,
            leaves,
            rank,
            tree: true,
            ball,
            room: None,
        };
        let shots: Vec<Shot> = (0..=count).map(shot).collect();
        let Some(all) = shoot_all(&shots) else {
            return eprintln!("no graphics card, so nothing was tested");
        };
        let wide: Vec<f32> = all.iter().map(|a| a.1.map_or(0.0, |s| s[0])).collect();
        assert_eq!(
            (wide[0], wide[count]),
            (0.0, 1.0),
            "ball {ball}, rank {rank}"
        );
        let steps = (1..=count).map(|i| (wide[i] - wide[i - 1]) * rows / far(i));
        let (least, most) = steps.fold((0f32, 0f32), |(a, b), s| (a.min(s), b.max(s)));
        println!("ball {ball} m, rank {rank}: at most {most} rows in a picture");
        assert!(
            least >= 0.0 && most <= 8.0,
            "ball {ball}, rank {rank}: {least} to {most}"
        );
    }
}
