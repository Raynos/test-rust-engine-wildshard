//! Somebody swims in the sea of a finished zone, and somebody sails on it: the file's own pages, materials and shaders, on
//! this machine's graphics card. `ZONE_FILE=/path/driftwood.wshard cargo test -p client the_sea_of_a_real_file`.
//! Made-up water once passed every test while in the page the first deep trough kept the body for good.

use super::*;
use crate::floats::floats;
use crate::plan::Bench;
use bytemuck::Zeroable;
use format::{Cluster, PageHeader};
use glam::Vec3;
use gpu::hero::{
    DIPS, FALLS, FALLS_ON, FOUND, HeroRow, KEPT, Part, Stand, WATER, heave_code, light_code,
};
use gpu::rows::{FrameRow, InstanceRow, SeenRow};
use wgpu::BufferUsages as B;
use wgpu::util::DeviceExt as _;

const PAGE: usize = PAGE_SIZE / 4;
const LIST: u32 = 92;
/// A cluster's place among those in view changes in every frame. So many are in view that its last 12 bits don't say it.
const IN_VIEW: usize = 9000;
const FIRST: usize = 8;
const DT: f32 = 1.0 / 30.0;
const SECONDS: f32 = 20.0;
/// In `ws_cluster`'s flags.
const BLENDED: u32 = 16;

/// The finest pages with moving water near the middle of the zone, and what is on them.
#[derive(Default)]
struct Sea {
    pages: Vec<u32>,
    /// By page: the slot of its near page.
    near: Vec<u32>,
    clusters: Vec<SeenRow>,
    job: usize,
    /// Corners of its triangles, where up to six of them meet.
    corners: Vec<Vec3>,
}

fn sea_of(zone: &Zone, facts: &Facts) -> Sea {
    let mut sea = Sea {
        job: usize::MAX,
        ..Sea::default()
    };
    let bench = &mut Bench::default();
    let tables = &zone.shard.tables;
    for g in (0..tables.groups.len() as u32).filter(|&g| tables.groups.get(g).unwrap().model == 0) {
        let group = tables.groups.get(g).unwrap();
        let middle = Vec3::from_slice(&group.sphere[..3]);
        if middle.with_y(0.0).length() - group.sphere[3] > 260.0 {
            continue;
        }
        let answer = zone.answer(bench, &Ask::Group(g)).unwrap();
        for (p, page) in answer[PAGES_AT..]
            .as_chunks::<PAGE_SIZE>()
            .0
            .iter()
            .enumerate()
        {
            let page: Vec<u32> = words(page);
            let head: &[PageHeader] = cast_slice(&page[..16]);
            let count = head[0].cluster_count as usize;
            let slot = (sea.pages.len() / PAGE) as u32;
            let clusters: &[Cluster] = cast_slice(&page[16..16 + count * 16]);
            let before = sea.clusters.len();
            for (i, c) in clusters
                .iter()
                .enumerate()
                .filter(|(_, c)| c.source == NONE)
            {
                let flags = page[16 + i * 16 + 15];
                let Some(look) = facts.looks.get(c.material as usize) else {
                    continue;
                };
                let wet = look.bits & PlacedRow::MIRROR != 0 || flags & BLENDED != 0;
                if look.job == NONE || look.bits & 8 == 0 || !wet {
                    continue;
                }
                if sea.job == usize::MAX {
                    sea.job = look.job as usize;
                }
                if sea.job != look.job as usize {
                    continue;
                }
                // Fire moves and is seen through as well. Water lies flat: so says `find` too.
                let [p, q, r] = triangle(&page, i);
                if (q - p).cross(r - p).normalize_or_zero().y.abs() < 0.8 {
                    continue;
                }
                sea.clusters.push(SeenRow {
                    cluster: slot * PAGE as u32 + 16 + i as u32 * 16,
                    material: c.material as u32 | 0xffff << 16,
                    bits: look.bits | LIST << 4,
                    ..Zeroable::zeroed()
                });
                sea.corners.push(p);
            }
            if sea.clusters.len() == before {
                continue;
            }
            sea.pages.extend(&page);
            sea.near.push(NONE);
            let of = tables.pages.get(group.first_page + p as u32).unwrap();
            if of.near_page != NONE {
                let near = zone.answer(bench, &Ask::Near(g, 1 << p)).unwrap();
                *sea.near.last_mut().unwrap() = (sea.pages.len() / PAGE) as u32;
                sea.pages
                    .extend(words::<u32>(&near[PAGES_AT..][..PAGE_SIZE]));
                sea.near.push(NONE);
            }
        }
    }
    sea
}

/// The corners of a cluster's first triangle, as `ws_cluster` and `ws_grid` read them.
fn triangle(page: &[u32], cluster: usize) -> [Vec3; 3] {
    let c = &page[16 + cluster * 16..][..16];
    let (offsets, triangles) = (page[4], page[5] & 0xffff);
    let three = page[(triangles / 4 + (c[11] >> 16)) as usize];
    let step = (-(c[7] as i8 as f32)).exp2();
    let from = Vec3::from_array([c[4], c[5], c[6]].map(f32::from_bits));
    [0, 8, 16].map(|k| {
        let n = (c[11] & 0xffff) + (three >> k & 63);
        let at = ((offsets >> 16) / 4 + n * 5) as usize;
        let (a, b) = (page[at], page[at + 1]);
        let grid = [a & 0x3ffff, a >> 18 | (b & 15) << 14, b >> 4 & 0x3ffff];
        from + Vec3::from_array(grid.map(|n| n as f32)) * step
    })
}

/// The card with that sea on it.
struct Card {
    device: wgpu::Device,
    queue: wgpu::Queue,
    find: (wgpu::ComputePipeline, wgpu::BindGroup),
    heave: (wgpu::ComputePipeline, [wgpu::BindGroup; 2]),
    keep: (wgpu::ComputePipeline, wgpu::BindGroup),
    frame: wgpu::Buffer,
    seen: wgpu::Buffer,
    rows: wgpu::Buffer,
    kept: wgpu::Buffer,
    back: wgpu::Buffer,
}

impl Card {
    fn new(sea: &Sea, facts: &Facts, code: &str) -> Option<Card> {
        let instance = wgpu::Instance::default();
        let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
        let (device, queue) =
            pollster::block_on(adapter.request_device(&Default::default())).ok()?;
        let buffer = |contents: &[u8], usage| {
            device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: None,
                contents,
                usage,
            })
        };
        let still = InstanceRow {
            transform: [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0],
            tint: [1.0; 4],
            space: InstanceRow::space(0, [255; 2]),
            ..Zeroable::zeroed()
        };
        let zones: Vec<_> = facts
            .spaces
            .iter()
            .map(|s| space_row(s, &facts.head.bounds))
            .collect();
        let mut live = facts.live.clone();
        live.resize(live.len().max(4), 0.0);
        let mut lists = [0u32; 258];
        lists[256] = IN_VIEW as u32;
        let mut falls_on = vec![0; FALLS.len() + FALLS_ON];
        falls_on[..FALLS.len()].copy_from_slice(&FALLS);
        // Whoever isn't sea is a cluster without triangles, on a page of its own.
        let pages: Vec<u32> = sea.pages.iter().copied().chain([0; PAGE]).collect();
        let near: Vec<u32> = sea.near.iter().copied().chain([NONE]).collect();
        let (store, uniform) = (B::STORAGE, B::UNIFORM | B::COPY_DST);
        let frame = buffer(bytemuck::bytes_of(&FrameRow::zeroed()), uniform);
        let pages = buffer(cast_slice(&pages), store);
        let seen = buffer(
            &vec![0; (FIRST + IN_VIEW) * size_of::<SeenRow>()],
            store | B::COPY_DST,
        );
        let instances = buffer(bytemuck::bytes_of(&still), store);
        let rows = buffer(bytemuck::bytes_of(&HeroRow::zeroed()), uniform);
        let found = buffer(&[255; FOUND], store);
        let kept = buffer(&[0; KEPT], store | B::COPY_SRC);
        let world = [
            frame.clone(),
            pages.clone(),
            buffer(cast_slice(&near), store),
            seen.clone(),
            instances.clone(),
            buffer(cast_slice(&zones), store),
            buffer(cast_slice(&facts.materials), store),
            buffer(cast_slice(&live), store),
        ];
        // The page's own layouts: what the water's shader reads beyond them would end the step there.
        let kind = |read_only| wgpu::BufferBindingType::Storage { read_only };
        let layout = |kinds: &[wgpu::BufferBindingType]| {
            let entries = kinds
                .iter()
                .zip(0..)
                .map(|(&ty, binding)| wgpu::BindGroupLayoutEntry {
                    binding,
                    visibility: wgpu::ShaderStages::COMPUTE,
                    ty: wgpu::BindingType::Buffer {
                        ty,
                        has_dynamic_offset: false,
                        min_binding_size: None,
                    },
                    count: None,
                });
            device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
                label: None,
                entries: &entries.collect::<Vec<_>>(),
            })
        };
        let mut kinds = [kind(true); 8];
        kinds[0] = wgpu::BufferBindingType::Uniform;
        let layouts = [
            layout(&kinds),
            layout(&[kind(false), wgpu::BufferBindingType::Uniform]),
        ];
        let bind = |layout: &wgpu::BindGroupLayout, parts: &[(u32, &wgpu::Buffer)]| {
            let entries = parts.iter().map(|(n, b)| wgpu::BindGroupEntry {
                binding: *n,
                resource: b.as_entire_binding(),
            });
            device.create_bind_group(&wgpu::BindGroupDescriptor {
                label: None,
                layout,
                entries: &entries.collect::<Vec<_>>(),
            })
        };
        let step = |code: String, name: &str, layout: Option<&wgpu::PipelineLayout>| {
            let source = wgpu::ShaderSource::Wgsl(code.into());
            let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
                label: None,
                source,
            });
            device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
                label: Some(name),
                layout,
                module: &module,
                entry_point: Some(name),
                compilation_options: Default::default(),
                cache: None,
            })
        };
        let both = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: None,
            bind_group_layouts: &[Some(&layouts[0]), Some(&layouts[1])],
            ..Default::default()
        });
        let heave = step(heave_code(code), "heave", Some(&both));
        let world: Vec<_> = (0..).zip(&world).collect();
        let groups = [
            bind(&layouts[0], &world),
            bind(&layouts[1], &[(0, &found), (1, &rows)]),
        ];
        let (lists, falls_on) = (
            buffer(cast_slice(&lists), store),
            buffer(cast_slice(&falls_on), store),
        );
        let own = [
            (0, &frame),
            (1, &pages),
            (3, &lists),
            (4, &seen),
            (5, &instances),
            (6, &found),
            (7, &kept),
            (8, &rows),
            (9, &falls_on),
        ];
        let light = |name: &str, uses: &[u32]| {
            let pipeline = step(light_code(), name, None);
            let parts: Vec<_> = own.into_iter().filter(|(n, _)| uses.contains(n)).collect();
            let group = bind(&pipeline.get_bind_group_layout(0), &parts);
            (pipeline, group)
        };
        let (find, keep) = (
            light("find", &[0, 1, 3, 4, 5, 6, 7, 8, 9]),
            light("keep", &[4, 6, 7, 8, 9]),
        );
        let back = device.create_buffer(&wgpu::BufferDescriptor {
            label: None,
            size: 8,
            usage: B::MAP_READ | B::COPY_DST,
            mapped_at_creation: false,
        });
        let heave = (heave, groups);
        Some(Card {
            find,
            heave,
            keep,
            frame,
            seen,
            rows,
            kept,
            back,
            device,
            queue,
        })
    }

    /// One frame: how high the water round that body is, and 1 + the list of the water, as the page hears them.
    fn frame(&self, time: f32, seen: &[SeenRow], stand: &Stand, eye: Vec3, list: u32) -> [f32; 2] {
        let frame = FrameRow {
            cam_pos: eye.extend(time).into(),
            // The sea's own clock, and its waves standing: `ws_sea`.
            right: [0.0, 0.0, 0.0, time],
            up: [0.0, 0.0, 0.0, 1.0],
            blend: [160.0, 240.0, 0.0, 0.0],
            ..Zeroable::zeroed()
        };
        let mut row = HeroRow::zeroed();
        row.stand(stand);
        row.waves_from(list);
        self.queue
            .write_buffer(&self.frame, 0, bytemuck::bytes_of(&frame));
        self.queue.write_buffer(&self.seen, 0, cast_slice(seen));
        self.queue
            .write_buffer(&self.rows, 0, bytemuck::bytes_of(&row));
        let mut encoder = self.device.create_command_encoder(&Default::default());
        {
            let mut pass = encoder.begin_compute_pass(&Default::default());
            pass.set_pipeline(&self.find.0);
            pass.set_bind_group(0, &self.find.1, &[]);
            pass.dispatch_workgroups((IN_VIEW as u32).div_ceil(4), 1, 1);
            if list > 0 {
                pass.set_pipeline(&self.heave.0);
                pass.set_bind_group(0, &self.heave.1[0], &[]);
                pass.set_bind_group(1, &self.heave.1[1], &[]);
                pass.dispatch_workgroups(1, 1, 1);
            }
            pass.set_pipeline(&self.keep.0);
            pass.set_bind_group(0, &self.keep.1, &[]);
            pass.dispatch_workgroups(1, 1, 1);
        }
        encoder.copy_buffer_to_buffer(&self.kept, WATER as u64, &self.back, 0, 8);
        self.queue.submit([encoder.finish()]);
        self.back
            .slice(..)
            .map_async(wgpu::MapMode::Read, |r| r.unwrap());
        self.device
            .poll(wgpu::PollType::wait_indefinitely())
            .unwrap();
        let told = bytemuck::pod_read_unaligned(&self.back.slice(..).get_mapped_range().unwrap());
        self.back.unmap();
        told
    }
}

#[test]
fn the_sea_of_a_real_file_lifts_swimmers_and_boats() {
    let Ok(path) = std::env::var("ZONE_FILE") else {
        return eprintln!("ZONE_FILE isn't set: nothing checked");
    };
    // Where the zone says that one can swim there is a sea. A lake to wade in only trembles.
    let swims = std::path::Path::new(&path).with_extension("water").exists();
    let (zone, facts, codes) = Zone::open(Box::new(std::fs::read(path).unwrap()), None).unwrap();
    let sea = sea_of(&zone, &facts);
    if sea.clusters.is_empty() {
        return println!("no water that moves");
    }
    let Some(card) = Card::new(&sea, &facts, &codes[sea.job]) else {
        return eprintln!("no graphics card here: nothing checked");
    };
    println!(
        "{} clusters of moving water on {} pages",
        sea.clusters.len(),
        sea.near.len()
    );
    let nothing = SeenRow {
        cluster: sea.pages.len() as u32 + 16,
        ..Zeroable::zeroed()
    };
    let mut random = 1u32;
    let mut spans = Vec::new();
    // Right where triangles and clusters meet, and a little beside. On foot in the water, and in a boat.
    for (n, corner) in sea
        .corners
        .iter()
        .step_by((sea.corners.len() / 6).max(1))
        .enumerate()
    {
        for (what, up, board) in [("swims", 1.4, 0.0), ("sails", 0.05, -DIPS)] {
            let place = *corner
                + if n % 2 == 0 {
                    Vec3::ZERO
                } else {
                    Vec3::new(0.31, 0.0, 0.17)
                };
            let (mut lifted, mut list, mut feet) = (0.0, 0, place - Vec3::Y * up);
            let (mut calm, mut told) = (f32::NAN, Vec::new());
            for i in 0..(SECONDS / DT) as usize {
                let mut seen = vec![nothing; FIRST + IN_VIEW];
                for c in &sea.clusters {
                    loop {
                        random = random.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                        let at = &mut seen[FIRST + (random >> 8) as usize % IN_VIEW];
                        if at.cluster == nothing.cluster {
                            *at = *c;
                            break;
                        }
                    }
                }
                let body = feet + Vec3::Y * lifted;
                let eye = feet + Vec3::new(0.0, 3.0, 5.5);
                let stand = Stand {
                    feet: body,
                    from_camera: body - eye,
                    yaw: 0.0,
                    space: 0,
                    light: [1.0; 2],
                    follow: 0.1,
                    feet_lit: true,
                    to_sun: Vec3::Y,
                    shows: 1.0,
                    board,
                    lifted,
                    part: Part::ALL,
                    other: false,
                };
                let [high, of] = card.frame(100.0 + i as f32 * DT, &seen, &stand, eye, list);
                if i == 0 {
                    // Nobody has asked its shader yet: this is the still water.
                    calm = high;
                    assert!(
                        (calm - place.y).abs() < 0.3,
                        "{what} at {place}: the water is found at {high}"
                    );
                    feet.y = calm - up;
                } else {
                    told.push(high);
                }
                list = of as u32;
                assert_eq!(list, LIST + 1, "{what} at {place}, frame {i}");
                lifted = floats(lifted, Some(high - calm), DT);
            }
            let (low, high) = told
                .iter()
                .fold((f32::MAX, f32::MIN), |(a, b), &h| (a.min(h), b.max(h)));
            let stays = told.windows(2).map(|w| w[0] == w[1]);
            let stays = stays.fold((0, 0), |(now, most), same| {
                if same {
                    (now + 1, most.max(now + 1))
                } else {
                    (0, most)
                }
            });
            // A wave goes through that height too, but from its last height it doesn't jump there.
            let falls = told
                .windows(2)
                .filter(|w| (w[1] - calm).abs() < 2e-3 && (w[0] - w[1]).abs() > 0.05)
                .count();
            println!(
                "{what} at {place:.1}: {low:.2} to {high:.2} m, still {calm:.2}; the same for {} frames, back to calm {falls} times",
                stays.1
            );
            assert!(
                stays.1 < 5,
                "{what} at {place}: the height stays for {} frames",
                stays.1
            );
            assert_eq!(falls, 0, "{what} at {place}: a frame without its waves");
            spans.push(high - low);
        }
    }
    let most = spans.iter().fold(0.0, |a: f32, &b| a.max(b));
    let least = if swims { 0.3 } else { 0.01 };
    assert!(
        most > least,
        "nobody goes up and down by more than {most} m"
    );
}
