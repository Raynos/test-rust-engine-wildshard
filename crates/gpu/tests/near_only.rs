//! Three searches go through every cluster in sight, and leave out unopened what begins too far from the eye: for the ground
//! under one's own feet, for that under a few inhabitants, and for what the shadows of inhabitants fall on. Here each looks
//! through the same made-up clusters twice, with that line in its shader and without it, on this machine's own card.
//! Without a card the tests say nothing and pass.

use bytemuck::Zeroable;
use glam::{Quat, Vec2, Vec3};
use gpu::bodies::{Casts, SUNS, falls_code};
use gpu::crowd::{Crowd, Stands, steps_code};
use gpu::hero::{FALLS, FALLS_ON, FOUND, HeroRow, KEPT, Part, Stand, light_code};
use gpu::rows::{InstanceRow, SeenRow, View, WARM_CLUSTERS};
use wgpu::util::DeviceExt as _;

const POST: &[u8] = include_bytes!("../../hero/tests/post.wshero");
/// Metres at which the steps of `cull` begin: `STEP_ENDS` in cut.wgsl.
const STEPS: [f32; 3] = [20.0, 50.0, 110.0];
/// Of hero_row.wgsl: how far to each side of the body its shadow is looked for, how long it is, and the height of its middle.
const WIDE: f32 = 1.9;
const LONG: f32 = 14.0;
const MIDDLE: f32 = 1.1;

/// The next number from 0 to 1.
struct Dice(u64);
impl Dice {
    fn next(&mut self) -> f32 {
        self.0 = self.0.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1_442_695_040_888_963_407);
        (self.0 >> 40) as f32 / (1u64 << 24) as f32
    }
    fn from(&mut self, a: f32, b: f32) -> f32 {
        a + (b - a) * self.next()
    }
}

/// A slanting sheet of two triangles that is one cluster. All metres count from the eye.
#[derive(Clone, Copy, Debug)]
struct Sheet {
    corner: Vec3,
    size: Vec2,
    /// How far it rises along x and along z in all. Never less than 0.
    rises: Vec2,
    flags: u32,
    bits: u32,
}
impl Sheet {
    /// Flat round a point under or over which it lies.
    fn round(middle: Vec3, size: f32) -> Self {
        Self {
            corner: middle - Vec3::new(size / 2.0, 0.0, size / 2.0),
            size: Vec2::splat(size),
            rises: Vec2::ZERO,
            flags: 0,
            bits: 0,
        }
    }
    fn at(&self, u: f32, v: f32) -> Vec3 {
        self.corner + Vec3::new(self.size.x * u, self.rises.x * u + self.rises.y * v, self.size.y * v)
    }
    fn middle(&self) -> Vec3 {
        self.at(0.5, 0.5)
    }
    fn radius(&self) -> f32 {
        let half = [self.at(0.0, 0.0), self.at(1.0, 0.0), self.at(0.0, 1.0), self.at(1.0, 1.0)];
        half.iter().map(|p| p.distance(self.middle())).fold(0.0, f32::max) + 0.01
    }
    fn begins(&self) -> f32 {
        self.middle().length() - self.radius()
    }
    /// As `cull` writes it: what one sees through has no step.
    fn seen(&self, cluster: u32, i: u32) -> SeenRow {
        let step = STEPS.iter().filter(|s| self.begins() >= **s).count() as u32;
        let step = if self.flags & 48 == 0 { step } else { 0 };
        SeenRow {
            cluster,
            material: 65535 << 16,
            bits: self.bits | step << 12,
            lamps: [i + 1, 0],
            lamp_base: i,
            ..Zeroable::zeroed()
        }
    }
}

/// The normal in two bytes, as `hero_oct` reads it.
fn oct(n: Vec3) -> u32 {
    let n = n / (n.x.abs() + n.y.abs() + n.z.abs());
    let sign = |v: f32| if v < 0.0 { -1.0 } else { 1.0 };
    let e = if n.z >= 0.0 { [n.x, n.y] } else { [(1.0 - n.y.abs()) * sign(n.x), (1.0 - n.x.abs()) * sign(n.y)] };
    let byte = |v: f32| u32::from((v * 127.0).round() as i8 as u8);
    byte(e[0]) | byte(e[1]) << 8
}

/// The sheets as pages, and as the clusters in sight. `eye` is where the camera stands in its cell.
fn pages(sheets: &[Sheet], eye: Vec3, dice: &mut Dice) -> (Vec<u32>, Vec<SeenRow>) {
    const IN_ONE: usize = 200;
    const PAGE: usize = 8192;
    const POINTS: usize = 3264;
    const TRIANGLES: usize = 7300;
    let mut words = vec![0u32; PAGE * sheets.len().div_ceil(IN_ONE)];
    let mut seen = vec![SeenRow::zeroed(); WARM_CLUSTERS as usize];
    for (i, s) in sheets.iter().enumerate() {
        let (page, n) = (i / IN_ONE * PAGE, i % IN_ONE);
        words[page + 4] = (POINTS as u32 * 4) << 16;
        words[page + 5] = TRIANGLES as u32 * 4;
        let at = page + 16 + n * 16;
        let ball = (s.middle() + eye).extend(s.radius()).to_array();
        let from = (s.corner + eye).to_array();
        for (to, v) in words[at..].iter_mut().zip(ball.iter().chain(&from)) {
            *to = v.to_bits();
        }
        words[at + 7] = 6; // steps of 1/64 m
        words[at + 11] = (n as u32 * 4) | (n as u32 * 2) << 10 | (n as u32) << 22;
        words[at + 12] = 2 << 8 | 4;
        words[at + 15] = s.flags;
        let normal = oct(Vec3::new(-s.rises.x / s.size.x, 1.0, -s.rises.y / s.size.y).normalize());
        for (c, (u, v)) in [(0.0, 0.0), (1.0, 0.0), (0.0, 1.0), (1.0, 1.0)].into_iter().enumerate() {
            let [x, y, z] = ((s.at(u, v) - s.corner) * 64.0).round().to_array().map(|v| v as u32);
            let point = page + POINTS + (n * 4 + c) * 5;
            words[point] = x | y << 18;
            words[point + 1] = y >> 14 | z << 4;
            words[point + 3] = normal | ((dice.next() * 255.0) as u32) << 16 | ((dice.next() * 255.0) as u32) << 24;
        }
        words[page + TRIANGLES + n * 2] = 2 << 8 | 1 << 16;
        words[page + TRIANGLES + n * 2 + 1] = 1 | 2 << 8 | 3 << 16;
        seen.push(s.seen(at as u32, i as u32));
    }
    (words, seen)
}

/// What a zone may put there: under and near these feet, and anywhere up to 260 m off; small stones, whole fields, slopes,
/// roofs, some of it seen through, moving, or water.
fn zone(dice: &mut Dice, feet: &[Vec3]) -> Vec<Sheet> {
    let mut sheets = Vec::new();
    for &f in feet {
        // A big flat one that they stand on the edge of: its middle is far off, and it begins near by.
        let mut field = Sheet::round(f - Vec3::Y * dice.from(0.0, 0.3), 240.0);
        field.corner.x += 119.0;
        sheets.push(field);
        let far = Sheet::round(f - Vec3::Y * dice.from(0.5, 8.0), dice.from(40.0, 300.0));
        sheets.push(far);
        for _ in 0..60 {
            let off = Vec3::new(dice.from(-20.0, 20.0), dice.from(-9.0, 1.0), dice.from(-20.0, 20.0));
            sheets.push(Sheet::round(f + off, dice.from(0.5, 30.0)));
        }
    }
    while sheets.len() < 1500 {
        let reach = dice.from(5.0, 260.0);
        let middle = Vec3::new(dice.from(-reach, reach), dice.from(-40.0, 15.0), dice.from(-reach, reach));
        let big = dice.next();
        sheets.push(Sheet::round(middle, 0.5 + big * big * big * 150.0));
    }
    for s in &mut sheets {
        if dice.next() < 0.5 {
            s.rises = Vec2::new(dice.next(), dice.next()) * s.size * 0.7;
            s.corner.y -= (s.rises.x + s.rises.y) / 2.0;
        }
        match dice.next() {
            v if v < 0.05 => s.flags = 1,         // both its sides are drawn
            v if v < 0.08 => s.flags = 16,        // blended
            v if v < 0.10 => s.flags = 8,         // cut out
            v if v < 0.13 => s.bits = 0x8000 | 8, // water
            v if v < 0.15 => s.bits = 8,          // moves
            _ => {}
        }
    }
    sheets
}

fn eye_at(pos: Vec3) -> View {
    View {
        cell: [0, 0],
        pos,
        rotation: Quat::IDENTITY,
        fov_y: 0.6,
        near: 0.1,
        skies: Default::default(),
        sky_look: 0.0,
        heaven: Default::default(),
        air: Default::default(),
        mist: None,
        time: 0.0,
        blend: (160.0, 240.0),
        holes: None,
        show_missing: false,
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
        signs_far: false,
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

/// The shader as it was: it opens whatever is in sight.
fn opens_all(code: &str) -> String {
    let leaves_out = |l: &&str| l.trim_start().starts_with("if (ws_begins(seen.bits) >");
    assert!(code.lines().any(|l| leaves_out(&l)), "it leaves out nothing");
    code.lines().filter(|l| !leaves_out(l)).flat_map(|l| [l, "\n"]).collect()
}

struct Card {
    device: wgpu::Device,
    queue: wgpu::Queue,
}
impl Card {
    fn new() -> Option<Self> {
        let adapter = pollster::block_on(wgpu::Instance::default().request_adapter(&Default::default())).ok()?;
        let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).ok()?;
        Some(Self { device, queue })
    }
    fn step(&self, code: String, entry: &str) -> wgpu::ComputePipeline {
        let module = self.device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: None,
            source: wgpu::ShaderSource::Wgsl(code.into()),
        });
        self.device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
            label: Some(entry),
            layout: None,
            module: &module,
            entry_point: Some(entry),
            compilation_options: Default::default(),
            cache: None,
        })
    }
    /// Goes once through all that is seen. `parts`: group, binding, what is in it, and whether it is a uniform. Returns what
    /// is in the ones of `back` afterwards.
    fn run(&self, step: &wgpu::ComputePipeline, parts: &[(u32, u32, &[u8], bool)], seen: usize, back: &[(u32, u32)]) -> Vec<Vec<u32>> {
        use wgpu::BufferUsages as B;
        let buffers: Vec<_> = (parts.iter())
            .map(|&(_, _, contents, uniform)| {
                let usage = if uniform { B::UNIFORM } else { B::STORAGE | B::COPY_SRC };
                self.device.create_buffer_init(&wgpu::util::BufferInitDescriptor { label: None, contents, usage })
            })
            .collect();
        let groups: Vec<_> = (0..=parts.iter().map(|p| p.0).max().unwrap())
            .map(|g| {
                let entries: Vec<_> = (parts.iter().zip(&buffers))
                    .filter(|(p, _)| p.0 == g)
                    .map(|(p, b)| wgpu::BindGroupEntry { binding: p.1, resource: b.as_entire_binding() })
                    .collect();
                let layout = &step.get_bind_group_layout(g);
                self.device.create_bind_group(&wgpu::BindGroupDescriptor { label: None, layout, entries: &entries })
            })
            .collect();
        let mut encoder = self.device.create_command_encoder(&Default::default());
        {
            let mut pass = encoder.begin_compute_pass(&Default::default());
            pass.set_pipeline(step);
            for (g, group) in (0..).zip(&groups) {
                pass.set_bind_group(g, group, &[]);
            }
            pass.dispatch_workgroups(seen.div_ceil(4) as u32, 1, 1);
        }
        let copies: Vec<_> = (back.iter())
            .map(|b| {
                let i = parts.iter().position(|p| (p.0, p.1) == *b).unwrap();
                let copy = self.device.create_buffer(&wgpu::BufferDescriptor {
                    label: None,
                    size: buffers[i].size(),
                    usage: B::MAP_READ | B::COPY_DST,
                    mapped_at_creation: false,
                });
                encoder.copy_buffer_to_buffer(&buffers[i], 0, &copy, 0, copy.size());
                copy
            })
            .collect();
        self.queue.submit([encoder.finish()]);
        for c in &copies {
            c.slice(..).map_async(wgpu::MapMode::Read, |r| r.unwrap());
        }
        self.device.poll(wgpu::PollType::wait_indefinitely()).unwrap();
        copies.iter().map(|c| bytemuck::pod_collect_to_vec::<u8, u32>(&c.slice(..).get_mapped_range().unwrap()[..])).collect()
    }
}

/// What both searches read of the world.
struct World {
    sheets: Vec<Sheet>,
    frame: Vec<u8>,
    pages: Vec<u32>,
    lists: Vec<u32>,
    seen: Vec<SeenRow>,
    copy: InstanceRow,
}
impl World {
    fn new(dice: &mut Dice, eye: Vec3, feet: &[Vec3]) -> Self {
        let sheets = zone(dice, feet);
        let (pages, seen) = pages(&sheets, eye, dice);
        let mut lists = vec![0u32; 258];
        lists[256] = sheets.len() as u32;
        Self {
            frame: bytemuck::bytes_of(&eye_at(eye).row(8, 8)).to_vec(),
            sheets,
            pages,
            lists,
            seen,
            copy: InstanceRow {
                transform: [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0],
                space: 0xffff_0000,
                ..Zeroable::zeroed()
            },
        }
    }
    fn parts(&self) -> [(u32, u32, &[u8], bool); 5] {
        [
            (0, 0, &self.frame, true),
            (0, 1, bytemuck::cast_slice(&self.pages), false),
            (0, 3, bytemuck::cast_slice(&self.lists), false),
            (0, 4, bytemuck::cast_slice(&self.seen), false),
            (0, 5, bytemuck::bytes_of(&self.copy), false),
        ]
    }
}

/// Somewhere so far from the eye, on a hillside: up to a third of the way below it or above.
fn somewhere(dice: &mut Dice, near: f32, far: f32) -> Vec3 {
    let (turn, up) = (dice.from(0.0, std::f32::consts::TAU), dice.from(-0.35, 0.2));
    Vec3::new(turn.cos(), up, turn.sin()).normalize() * dice.from(near, far)
}
/// Sea level, a cliff, and Sky Reach.
const HIGH: [f32; 3] = [2.0, 95.0, 640.0];

#[test]
fn the_ground_under_a_few_people_is_the_same() {
    let Some(card) = Card::new() else { return };
    let steps = [steps_code(), opens_all(&steps_code())].map(|code| card.step(code, "crowd_find"));
    let (mut ground, mut left_out) = (0, 0);
    for case in 0..60u64 {
        let mut dice = Dice(0x51ab_0000 + case);
        let eye = Vec3::new(400.0, HIGH[case as usize % 3], 700.0);
        let mut feet: Vec<_> = (0..7).map(|_| somewhere(&mut dice, 1.5, 60.0)).collect();
        // In every third one of the eight stands beyond the last step, and in every third all stand close by.
        feet.push(match case % 3 {
            0 => somewhere(&mut dice, 101.0, 190.0),
            _ => somewhere(&mut dice, 1.5, 9.0),
        });
        if case % 3 == 1 {
            feet.iter_mut().for_each(|f| *f *= 0.15);
        }
        let world = World::new(&mut dice, eye, &feet);
        let mut crowd = Crowd::default();
        for (light, &from_camera) in (0..).zip(&feet) {
            let stands = Stands {
                feet: from_camera + eye,
                from_camera,
                yaw: 0.4,
                space: 1,
                part: Part::ALL,
                turn: Quat::IDENTITY,
                board: None,
                moments: &[],
            };
            let row = crowd.add(&stands).unwrap();
            assert!(crowd.ask(row, light, true));
        }
        let far = f32::from_bits(bytemuck::cast_slice::<u8, u32>(bytemuck::bytes_of(crowd.asks()))[1]);
        assert!((far - 10.0 - feet.iter().map(|f| f.length()).fold(0.0, f32::max)).abs() < 1e-3);
        let begins = |s: &SeenRow| [0.0, 20.0, 50.0, 110.0][(s.bits >> 12 & 3) as usize];
        left_out += world.seen.iter().filter(|s| begins(s) > far).count();
        let found = [255; gpu::crowd::FOUND];
        let own: [(u32, u32, &[u8], bool); 3] = [
            (1, 1, bytemuck::cast_slice(crowd.rows()), false),
            (1, 5, &found, false),
            (1, 6, bytemuck::bytes_of(crowd.asks()), true),
        ];
        let parts = [&world.parts()[..], &own].concat();
        let [new, old] = steps.each_ref().map(|s| card.run(s, &parts, world.sheets.len(), &[(1, 5)]).remove(0));
        assert_eq!(new, old, "case {case}");
        ground += old.iter().filter(|v| **v != u32::MAX).count();
    }
    println!("{ground} points with ground, {left_out} clusters left unopened");
    assert!(ground > 1000 && left_out > 10_000);
}

#[test]
fn what_the_shadows_of_people_fall_on_is_the_same() {
    let Some(card) = Card::new() else { return };
    let steps = [falls_code(), opens_all(&falls_code())].map(|code| card.step(code, "living_falls"));
    let mut all = 0;
    for case in 0..60u64 {
        let mut dice = Dice(0x7e11_0000 + case);
        let eye = Vec3::new(400.0, HIGH[case as usize % 3], 700.0);
        let feet: Vec<_> = (0..SUNS).map(|_| somewhere(&mut dice, 1.5, 40.0)).collect();
        // Down to 4 degrees above the horizon: the longest shadow.
        let to_sun = Vec3::new(0.7, [0.07, 0.3, 1.2][case as usize / 3 % 3], -0.7).normalize();
        let world = World::new(&mut dice, eye, &feet);
        let mut words = vec![SUNS as u32, 0, 0, 0];
        words.extend((0..SUNS as u32).map(|k| k | 1 << 16));
        words.extend(feet.iter().flat_map(|f| f.extend(1.0).to_array().map(f32::to_bits)));
        words.extend(feet.iter().flat_map(|_| to_sun.extend(1.0).to_array().map(f32::to_bits)));
        assert_eq!(words.len() * 4, size_of::<Casts>());
        let falls = vec![0u32; 4 + 3000 * 4];
        let own: [(u32, u32, &[u8], bool); 2] =
            [(1, 10, bytemuck::cast_slice(&falls), false), (1, 11, bytemuck::cast_slice(&words), true)];
        let parts = [&world.parts()[..], &own].concat();
        let [new, old] = steps.each_ref().map(|s| {
            let list = card.run(s, &parts, world.sheets.len(), &[(1, 10)]).remove(0);
            let many = list[0] as usize / 3;
            let mut each: Vec<_> = list[4..].as_chunks::<4>().0[..many].to_vec();
            each.sort_unstable();
            each
        });
        assert_eq!(new, old, "case {case}");
        all += old.len();
    }
    println!("{all} triangles");
    assert!(all > 3000);
}

/// Ground, water and lamps are the same. Of what the shadow may fall on, only what lies past its end may be missing.
#[test]
fn what_is_under_one_s_own_feet_is_the_same() {
    let Some(card) = Card::new() else { return };
    let steps = [light_code(), opens_all(&light_code())].map(|code| card.step(code, "find"));
    let hero = hero::Hero::read(POST).unwrap();
    let (mut all, mut fewer) = (0, 0);
    for case in 0..90u64 {
        let mut dice = Dice(0x0e60_0000 + case);
        let eye = Vec3::new(400.0, HIGH[case as usize % 3], 700.0);
        // On foot, on a mount, and farther than any camera stands.
        let (near, far) = [(1.0, 8.0), (8.0, 25.0), (25.0, 90.0)][case as usize / 9 % 3];
        let from_camera = somewhere(&mut dice, near, far);
        let to_sun = Vec3::new(0.7, [0.07, 0.3, 1.2][case as usize / 3 % 3], -0.7).normalize();
        let world = World::new(&mut dice, eye, &[from_camera]);
        let mut row = HeroRow::new(&hero).unwrap();
        row.stand(&Stand {
            feet: from_camera + eye,
            from_camera,
            yaw: 0.4,
            space: 1,
            light: [1.0, 1.0],
            follow: 1.0,
            feet_lit: true,
            to_sun,
            shows: 1.0,
            // On foot, in a boat, and on a board over water.
            board: [0.0, -2.5, 2.5][case as usize % 3],
            lifted: dice.from(-2.0, 2.0),
            part: Part::ALL,
            other: false,
        });
        let mut falls = vec![0u32; FALLS.len() + FALLS_ON];
        falls[..FALLS.len()].copy_from_slice(&FALLS);
        falls[0] = 0;
        let (found, kept) = ([255; FOUND], [0; KEPT]);
        let own: [(u32, u32, &[u8], bool); 4] = [
            (0, 6, &found, false),
            (0, 7, &kept, false),
            (0, 8, bytemuck::bytes_of(&row), true),
            (0, 9, bytemuck::cast_slice(&falls), false),
        ];
        let parts = [&world.parts()[..], &own].concat();
        let [new, old] = steps.each_ref().map(|s| {
            let mut both = card.run(s, &parts, world.sheets.len(), &[(0, 6), (0, 9)]);
            let list = both.remove(1);
            let many = list[0] as usize / 3;
            let mut each: Vec<_> = list[4..].as_chunks::<3>().0[..many].to_vec();
            each.sort_unstable();
            (both.remove(0), each)
        });
        assert_eq!(new.0, old.0, "case {case}");
        assert!(new.1.iter().all(|t| old.1.binary_search(t).is_ok()), "case {case}: more than before");
        let right = Vec3::Y.cross(to_sun).normalize();
        let up = to_sun.cross(right);
        for t in old.1.iter().filter(|t| new.1.binary_search(t).is_err()) {
            fewer += 1;
            let sheet = &world.sheets[((t[0] >> 6) - WARM_CLUSTERS) as usize];
            for i in 0..200 * 200 {
                let p = sheet.at((i % 200) as f32 / 199.0, (i / 200) as f32 / 199.0) - from_camera - Vec3::Y * MIDDLE;
                let aside = p.dot(right).abs().max(p.dot(up).abs());
                assert!(aside > WIDE || -p.dot(to_sun) > LONG || p.dot(to_sun) > LONG, "case {case}: {sheet:?} lies in the shadow");
            }
        }
        all += old.1.len();
    }
    println!("{all} triangles, {fewer} of them past the shadow's end and now left out");
    assert!(all > 1000);
}
