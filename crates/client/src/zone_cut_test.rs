//! The cut of copies, as `cut_copies.wgsl` makes it on this machine's own graphics card, against
//! one worked out here. The numbers go through the zone's real tables, because that's where the
//! two sides once meant different things. Without a card the test says so and passes.

use super::tests::{kid, page_with};
use super::*;
use crate::links::kid_words;
use bytemuck::Zeroable;
use format::read::Split;
use format::{Cluster, Group, Model};
use gpu::rows::{CellRow, FrameRow, InstanceRow, PartRow, TABLE_CELLS, TABLE_MODELS, TABLE_SHAPES};
use std::collections::BTreeMap;
use wgpu::util::DeviceExt as _;

const PAGE: usize = PAGE_SIZE / 4;
const REACH: f32 = 400.0;
const FRAME: u32 = 7;
/// Rows in use by zones before this one.
const FIRST_PART: u32 = 37;
/// And of its kind.
const FIRST_SHAPE: u32 = 11;
const FIRST_MODEL: u32 = 5;
const FIRST_COPY: u32 = 3;
const CARRIER: u32 = 1;

/// The groups of one model, coarsest first: the error, and which of the model's groups are finer.
type Tree = &'static [(f32, &'static [usize])];
/// Different on purpose, so that no model can stand in for another.
const TREES: [Tree; 3] = [
    &[(f32::MAX, &[1]), (0.9, &[2, 3]), (0.2, &[]), (0.1, &[])],
    &[
        (f32::MAX, &[1, 2]),
        (0.5, &[3]),
        (0.02, &[]),
        (0.3, &[4]),
        (0.05, &[]),
    ],
    &[(f32::MAX, &[1]), (0.07, &[])],
];

/// By a cluster's record and the copy it is part of: its weight, of 65,535.
type Cut = BTreeMap<(u32, u32), u32>;

fn wanted(error: f32, away: f32, radius: f32) -> f32 {
    if error > 1e30 {
        return 1.0;
    }
    let reach = error * REACH;
    ((reach - (away - radius).max(0.0)) / (reach * 0.25)).clamp(0.0, 1.0)
}

#[test]
fn every_model_of_a_zone_is_cut_by_its_own_groups() {
    // Model 0 is the zone's own shape, with one group. Groups are sorted coarse first over the
    // whole zone, so those of different models take turns.
    let mut groups = vec![Group {
        page_count: 1,
        ..Group::zeroed()
    }];
    let mut number = BTreeMap::new();
    for step in 0..5 {
        for (m, tree) in TREES.iter().enumerate() {
            let Some(&(error, _)) = tree.get(step) else {
                continue;
            };
            number.insert((m, step), groups.len() as u32);
            groups.push(Group {
                model: m as u16 + 1,
                sphere: [0.0, 0.0, 0.0, 2.0],
                error,
                page_count: 1,
                ..Group::zeroed()
            });
        }
    }
    let ball = Model {
        sphere: [0.0, 0.0, 0.0, 2.0],
        ..Model::zeroed()
    };
    let (all, own) = ([ball; TREES.len() + 1], groups.len());
    let tables = Tables {
        models: &all,
        groups: Split {
            far: &groups,
            near: &[],
        },
        edges: Split {
            far: &[],
            near: &[],
        },
        pages: Split {
            far: &[],
            near: &[],
        },
        segments: Split {
            far: &[],
            near: &[],
        },
    };
    // Models that are seen from furthest away get the first parts, whatever their numbers.
    let far = [0.0, 1.0, 3.0, 2.0];
    let errors = tables.groups.iter().map(|g| far[g.model as usize]);
    let (models, shapes, first_part, _) = models(&tables, &errors.collect::<Vec<_>>(), &[]);

    let mut parts = vec![PartRow::default(); shapes.len()];
    // A page for every group: a cluster that nothing replaces, and one for each finer group.
    let mut pages = vec![0u32; (own + 1) * PAGE];
    for (&(m, step), &group) in &number {
        let kids = TREES[m][step].1.iter().map(|k| number[&(m, *k)]);
        let kids: Vec<_> = kids.map(kid).collect();
        let cluster = |source| Cluster {
            group,
            source,
            triangle_count: 5,
            ..Default::default()
        };
        let mut clusters = vec![cluster(NONE)];
        clusters.extend(kids.iter().map(|k| cluster(k.group)));
        let mut page = page_with(&clusters);
        let part = first_part[group as usize];
        let around = Around {
            group,
            kids: kids.iter().map(kid_words).collect(),
            kid_parts: kids.iter().map(|k| first_part[k.group as usize]).collect(),
            ..Default::default()
        };
        patch(&mut page, &around, part, &mut Default::default()).unwrap();
        pages[group as usize * PAGE..][..PAGE].copy_from_slice(&page);
        // What the first step of the cut writes for a page that is drawn.
        let row = &mut parts[part as usize];
        (row.page_morph, row.frame) = (gpu::rows::whole_page(group) | 0xffff << 16, FRAME);
        row.hidden = (1 << kids.len()) - 1;
    }

    // Copies of all models at many distances, on a page after those of the groups.
    let at = own * PAGE;
    let (mut spots, mut copies) = (Vec::<[u32; 4]>::new(), Vec::new());
    for m in 0..TREES.len() {
        let run = at + 16 + m * 4;
        pages[run] = m as u32 + 1;
        for i in 0..150 {
            let away = 1.0 + (i * i) as f32 * 0.021 + m as f32 * 0.3;
            let record = at + 64 + copies.len() * 8;
            pages[record] = away.to_bits();
            // Not turned, at its own size: 1.0 in 16 bits, three times.
            (pages[record + 5], pages[record + 6]) = (0x3c00_3c00, 0x3c00);
            spots.push([record as u32, run as u32, CARRIER, 0xffff << 16]);
            copies.push((m, away));
        }
    }

    let mut expected = Cut::new();
    for (c, &(m, away)) in copies.iter().enumerate() {
        for (step, &(error, kids)) in TREES[m].iter().enumerate() {
            let weight = wanted(error, away, 2.0);
            if weight <= 0.0 {
                continue;
            }
            let records = number[&(m, step)] * PAGE as u32 + 16;
            let left = kids
                .iter()
                .map(|&k| wanted(TREES[m][k].0, away, 2.0) <= 0.0);
            for (i, shows) in std::iter::once(true).chain(left).enumerate() {
                if shows {
                    let key = (records + i as u32 * 16, c as u32);
                    expected.insert(key, (weight * 65535.0).round() as u32);
                }
            }
        }
    }

    let mut words = vec![0u32; TABLE_SHAPES as usize + (FIRST_SHAPE as usize + 64) * 5];
    let cell = CellRow {
        models: FIRST_MODEL,
        parts: FIRST_PART,
        shapes: FIRST_SHAPE,
        part_count: parts.len() as u32,
        ..Default::default()
    };
    words[TABLE_CELLS as usize..][..16].copy_from_slice(cast_slice(&[cell]));
    let first = (TABLE_MODELS + FIRST_MODEL * 8) as usize;
    words[first..first + models.len() * 8].copy_from_slice(cast_slice(&models));
    let first = TABLE_SHAPES as usize + FIRST_SHAPE as usize * 5;
    words[first..first + shapes.len() * 5].copy_from_slice(cast_slice(&shapes));
    let mut rows = vec![PartRow::default(); FIRST_PART as usize];
    rows.extend(parts);

    let Some(cut) = on_the_card(&pages, &spots, &words, &rows, |_| ()) else {
        eprintln!("no graphics card, so nothing was compared");
        return;
    };
    for key in expected.keys().chain(cut.keys()) {
        let (a, b) = (expected.get(key), cut.get(key));
        let same = matches!((a, b), (Some(a), Some(b)) if a.abs_diff(*b) <= 2);
        let (model, away) = copies[key.1 as usize];
        assert!(
            same,
            "model {model}, {away} m away, cluster {}: {a:?} here, {b:?} on the card",
            key.0
        );
    }
    assert!(expected.len() > copies.len());
}

/// `format::batch::SHOWN`: a crown inside another isn't drawn while its shader hides it, but it may be the one that throws the shadow.
#[test]
fn a_copy_that_its_shader_hides_is_left_out_for_the_eye_and_not_for_the_sun() {
    let group = Group { model: 1, sphere: [0.0, 0.0, 0.0, 2.0], error: f32::MAX, page_count: 1, ..Group::zeroed() };
    let groups = [Group { page_count: 1, ..Group::zeroed() }, group];
    let ball = [Model { sphere: [0.0, 0.0, 0.0, 2.0], ..Model::zeroed() }; 2];
    let tables = Tables {
        models: &ball,
        groups: Split { far: &groups, near: &[] },
        edges: Split { far: &[], near: &[] },
        pages: Split { far: &[], near: &[] },
        segments: Split { far: &[], near: &[] },
    };
    let (models, shapes, first_part, _) = models(&tables, &[0.0, 1.0], &[]);
    let mut page = page_with(&[Cluster { group: 1, source: NONE, triangle_count: 5, ..Default::default() }]);
    let part = first_part[1];
    patch(&mut page, &Around { group: 1, ..Default::default() }, part, &mut Default::default()).unwrap();
    let mut rows = vec![PartRow::default(); FIRST_PART as usize + shapes.len()];
    let row = &mut rows[(FIRST_PART + part) as usize];
    (row.page_morph, row.frame) = (gpu::rows::whole_page(1) | 0xffff << 16, FRAME);

    // Two runs of the same model, the first with a mark at 104 m. With its ball and the 2 m that a shader may move it, a copy
    // is wholly nearer than that up to 100 m.
    let mut pages = vec![0u32; 3 * PAGE];
    pages[PAGE..2 * PAGE].copy_from_slice(&page);
    let (at, away) = (2 * PAGE, [10.0f32, 35.0, 60.0, 99.0, 101.0, 150.0]);
    let mut spots = Vec::new();
    for (run, mark) in [(at + 16, (104.0 / format::batch::SHOWN) as u32), (at + 20, 0)] {
        (pages[run], pages[run + 1]) = (1, mark << 24);
        for x in away {
            let record = at + 64 + spots.len() * 8;
            pages[record] = (x + if mark == 0 { 0.25 } else { 0.0 }).to_bits();
            (pages[record + 5], pages[record + 6]) = (0x3c00_3c00, 0x3c00);
            spots.push([record as u32, run as u32, CARRIER, 0xffff << 16]);
        }
    }
    let mut words = vec![0u32; TABLE_SHAPES as usize + (FIRST_SHAPE as usize + 8) * 5];
    let cell = CellRow { models: FIRST_MODEL, parts: FIRST_PART, shapes: FIRST_SHAPE, part_count: shapes.len() as u32, ..Default::default() };
    words[TABLE_CELLS as usize..][..16].copy_from_slice(cast_slice(&[cell]));
    words[(TABLE_MODELS + FIRST_MODEL * 8) as usize..][..models.len() * 8].copy_from_slice(cast_slice(&models));
    words[TABLE_SHAPES as usize + FIRST_SHAPE as usize * 5..][..shapes.len() * 5].copy_from_slice(cast_slice(&shapes));

    // Zones' own shaders end at `live` metres. `soft`: 0 for the eye, with nothing left out as hidden, and -1 for the sun.
    let taken = |live: f32, soft: f32| -> Option<[Vec<f32>; 2]> {
        let cut = on_the_card(&pages, &spots, &words, &rows, |f| (f.blend[1], f.soft[3]) = (live, soft))?;
        let there = |copy: usize| cut.keys().any(|k| k.1 as usize == copy);
        Some([0, 1].map(|run| (0..away.len()).filter(|i| there(run * away.len() + i)).map(|i| away[i]).collect()))
    };
    let Some(eye) = taken(240.0, 0.0) else {
        eprintln!("no graphics card, so nothing was compared");
        return;
    };
    assert_eq!(eye, [vec![101.0, 150.0], away.to_vec()], "for the eye, with the mark and without");
    assert_eq!(taken(40.0, 0.0).unwrap(), [vec![60.0, 99.0, 101.0, 150.0], away.to_vec()], "painted steps begin at 40 m");
    for live in [240.0, 40.0] {
        assert_eq!(taken(live, -1.0).unwrap(), [away.to_vec(), away.to_vec()], "for the sun, shaders up to {live} m");
    }
}

fn on_the_card(
    pages: &[u32],
    spots: &[[u32; 4]],
    tables: &[u32],
    parts: &[PartRow],
    look: impl Fn(&mut FrameRow),
) -> Option<Cut> {
    const MOST: usize = 8192;
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).ok()?;
    let steps = gpu::wgsl::cut_steps(&gpu::rows::PoolSizes::LAPTOP);
    let pipeline = |name: &str| {
        let (entry, code) = steps.iter().find(|s| s.0 == name).unwrap();
        let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: None,
            source: wgpu::ShaderSource::Wgsl(code.into()),
        });
        device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
            label: None,
            layout: None,
            module: &module,
            entry_point: Some(entry),
            compilation_options: Default::default(),
            cache: None,
        })
    };
    let (place, choose) = (pipeline("place"), pipeline("choose"));

    let still = InstanceRow {
        transform: [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0],
        tint: [1.0; 4],
        ..Zeroable::zeroed()
    };
    let mut frame = FrameRow {
        planes: [[0.0, 0.0, 0.0, 1.0]; 5], // everything is in view
        cut: [REACH, 0.0, 0.0, 0.0],
        soft: [1.0, 0.0, 1.0, 0.0],
        counts: [FRAME, 0, FIRST_COPY, 0],
        ..Zeroable::zeroed()
    };
    look(&mut frame);
    let buffer = |contents: &[u8], usage| {
        device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: None,
            contents,
            usage: usage | wgpu::BufferUsages::COPY_SRC,
        })
    };
    let store = |bytes: &[u8]| buffer(bytes, wgpu::BufferUsages::STORAGE);
    let placed = store(&vec![0; MOST * 16]);
    let instances = vec![still; FIRST_COPY as usize + spots.len()];
    let instances = store(cast_slice(&instances));
    let next = store(&[0; 32 + 128 * 4]);
    let done = [0, 0, 0, spots.len() as u32, 0, 0, 0, 0];
    let uniform = wgpu::BufferUsages::UNIFORM;
    let (chores, chores_next) = (store(&vec![0; MOST * 16]), store(&[0; 32 + 128 * 4]));
    let frame = buffer(bytemuck::bytes_of(&frame), uniform);
    let pages_there = store(cast_slice(pages));
    let (tables, parts) = (store(cast_slice(tables)), store(cast_slice(parts)));
    let (copies, done) = (store(cast_slice(spots)), store(cast_slice(&done)));
    let group = |pipeline: &wgpu::ComputePipeline, own: &[&wgpu::Buffer]| {
        let own = own.iter().copied().zip(3..);
        let all = [(&frame, 0), (&pages_there, 1)].into_iter().chain(own);
        let entries = all.map(|(b, binding)| wgpu::BindGroupEntry {
            binding,
            resource: b.as_entire_binding(),
        });
        device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: None,
            layout: &pipeline.get_bind_group_layout(0),
            entries: &entries.collect::<Vec<_>>(),
        })
    };
    let first = [&copies, &tables, &chores, &instances, &chores_next, &done];
    let then = [
        &chores,
        &tables,
        &parts,
        &placed,
        &instances,
        &next,
        &chores_next,
    ];
    let (first, then) = (group(&place, &first), group(&choose, &then));
    // What hides others: nothing, and `soft.w` is 0, so nobody asks.
    let nothing = device.create_texture(&wgpu::TextureDescriptor {
        label: None,
        size: Default::default(),
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: wgpu::TextureFormat::R32Float,
        usage: wgpu::TextureUsages::TEXTURE_BINDING,
        view_formats: &[],
        texture_binding_view_dimension: None,
    });
    let hidden = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: None,
        layout: &place.get_bind_group_layout(1),
        entries: &[wgpu::BindGroupEntry {
            binding: 0,
            resource: wgpu::BindingResource::TextureView(&nothing.create_view(&Default::default())),
        }],
    });
    let mut encoder = device.create_command_encoder(&Default::default());
    {
        let mut pass = encoder.begin_compute_pass(&Default::default());
        pass.set_pipeline(&place);
        pass.set_bind_group(0, &first, &[]);
        pass.set_bind_group(1, &hidden, &[]);
        pass.dispatch_workgroups(spots.len().div_ceil(64) as u32, 1, 1);
        // The page lets the first step say how many. All there is room for is as good here.
        pass.set_pipeline(&choose);
        pass.set_bind_group(0, &then, &[]);
        pass.dispatch_workgroups(MOST.div_ceil(64) as u32, 1, 1);
    }
    queue.submit([encoder.finish()]);

    let read = |b: &wgpu::Buffer| -> Vec<u32> {
        let back = device.create_buffer(&wgpu::BufferDescriptor {
            label: None,
            size: b.size(),
            usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let mut encoder = device.create_command_encoder(&Default::default());
        encoder.copy_buffer_to_buffer(b, 0, &back, 0, b.size());
        queue.submit([encoder.finish()]);
        back.slice(..)
            .map_async(wgpu::MapMode::Read, |r| r.expect("map"));
        device
            .poll(wgpu::PollType::wait_indefinitely())
            .expect("poll");
        let view = back.slice(..).get_mapped_range().expect("mapped");
        bytemuck::pod_collect_to_vec(&view[..])
    };
    let next = read(&next);
    let (count, lost) = (next[3] as usize, next[5]);
    assert!(count <= MOST && lost == 0, "{count} clusters, {lost} lost");
    // The copies come out in any order, but each stands where it stood.
    let instances: Vec<InstanceRow> = bytemuck::pod_collect_to_vec(&read(&instances));
    let stands = |s: &[u32; 4]| f32::from_bits(pages[s[0] as usize]);
    let placed = read(&placed);
    let cut = placed.as_chunks::<4>().0[..count].iter().map(|p| {
        let x = instances[p[1] as usize].transform[3];
        let copy = spots.iter().position(|s| stands(s) == x);
        ((p[0], copy.expect("a copy we made") as u32), p[2] >> 16)
    });
    Some(cut.collect())
}
