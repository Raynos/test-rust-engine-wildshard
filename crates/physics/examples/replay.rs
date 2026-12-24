//! Native recorder and bare wasm worker benchmark. See replay.mjs.
use format::solid::SLOT;
use glam::Vec3;
use physics::{Ask, Body, EYES, Near, Touch, Walker, Wish};
use std::cell::RefCell;
#[cfg(feature = "touch-baseline")]
use touch as physics;

const FRAMES: usize = 900;
const CELL: f32 = format::GROUND_CELL;
type Frame = [u32; 10];

struct Replay {
    pool: Touch,
    walker: Walker,
    start: Vec3,
    data: Vec<u32>,
    frames: Vec<Frame>,
}
impl Replay {
    fn fetch(&mut self, near: &[Near], p: Vec3, velocity: Vec3) -> usize {
        let mut asks = [Ask::Tables { zone: 0 }; 6];
        let n = self.pool.plan(near, p, velocity, &mut asks);
        let len = self.data[0] as usize;
        for a in &asks[..n] {
            match *a {
                Ask::Tables { zone } => self
                    .pool
                    .put_tables(zone, bytemuck::cast_slice(&self.data[1..1 + len])),
                Ask::Page { zone, page } => {
                    let i = 1 + len + page as usize * SLOT;
                    self.pool
                        .put_page(zone, page, Some(&self.data[i..i + SLOT]));
                }
            }
        }
        n
    }
}

thread_local! {
    static DATA:RefCell<Vec<u32>>=const{RefCell::new(Vec::new())};
    static RUN:RefCell<Option<Replay>>=const{RefCell::new(None)};
}
#[unsafe(no_mangle)]
pub fn input(words: usize) -> *mut u32 {
    DATA.with_borrow_mut(|v| {
        v.resize(words, 0);
        v.as_mut_ptr()
    })
}
#[unsafe(no_mangle)]
pub fn load() -> usize {
    let data = DATA.take();
    let mut r = Replay {
        pool: Touch::new(),
        data,
        walker: Walker::new(Vec3::ZERO, Vec3::ZERO),
        start: Vec3::ZERO,
        frames: vec![[0; 10]; FRAMES],
    };
    let near = [Near::default()];
    while r.fetch(&near, Vec3::ZERO, Vec3::ZERO) > 0 {}
    let top = Vec3::new(4., 350., -8.);
    let down = -Vec3::Y * 650.;
    let h = r.pool.sweep(&near, &Body::ball(0.3), top, down).unwrap();
    r.start = top + down * h.part + Vec3::Y * EYES;
    while r.fetch(&near, r.start, Vec3::ZERO) > 0 {}
    let bytes = r.pool.bytes();
    RUN.set(Some(r));
    bytes
}
#[unsafe(no_mangle)]
pub fn walk(i: usize) -> *const Frame {
    RUN.with_borrow_mut(|r| {
        let r = r.as_mut().unwrap();
        if i == 0 {
            r.walker = Walker::new(r.start, Vec3::ZERO);
        }
        let way = [Vec3::X, Vec3::Z, -Vec3::X, -Vec3::Z][(i / 113) % 4];
        r.walker.go(
            &r.pool,
            &[Near::default()],
            Wish {
                way,
                run: i % 190 > 80,
                jump: i % 139 == 70,
                ..Default::default()
            },
            1. / 60.,
        );
        let w = r.walker;
        let frame = &mut r.frames[i];
        for (a, b) in
            frame
                .as_chunks_mut::<3>()
                .0
                .iter_mut()
                .zip([w.feet(), w.velocity(), w.eyes()])
        {
            a.copy_from_slice(&b.to_array().map(f32::to_bits));
        }
        frame[9] = w.stands_on().map_or(u32::MAX, u32::from);
        assert_eq!(w.counts.held, 0);
        r.frames.as_ptr()
    })
}

#[unsafe(no_mangle)]
pub fn stream(i: usize, speed: f32) -> u32 {
    RUN.with_borrow_mut(|r| {
        let r = r.as_mut().unwrap();
        let x = i as f32 * speed / 60.;
        let cell = (x / CELL).round() as i32;
        let near = [0, 1, -1].map(|j| Near {
            zone: (cell + j + 1) as u32,
            at: Vec3::X * CELL * j as f32,
        });
        let p = Vec3::new(x - cell as f32 * CELL, r.start.y, -8.);
        let n = r.fetch(&near, p, Vec3::X * speed);
        n as u32 + 256 * u32::from(!r.pool.ready(&near, p, 1., 0.))
    })
}
#[unsafe(no_mangle)]
pub fn reset() {
    if let Some(r) = RUN.take() {
        DATA.set(r.data);
    }
}
#[unsafe(no_mangle)]
pub fn short() -> u32 {
    RUN.with_borrow(|r| r.as_ref().unwrap().pool.stats().short)
}

#[cfg(target_arch = "wasm32")]
fn main() {}
#[cfg(not(target_arch = "wasm32"))]
fn main() {
    use format::solid::Solid;
    use std::{fs, time::Instant};
    let name = std::env::args()
        .nth(1)
        .unwrap_or_else(|| "village".to_string());
    let bytes = fs::read(format!("out/play/{name}.wshard")).unwrap();
    let shard = format::Shard::parse(&bytes).unwrap();
    let solid = Solid::parse(shard.solid, shard.solid_pages.len() as u64).unwrap();
    let mut data = vec![(shard.solid.len() / 4) as u32];
    data.extend_from_slice(bytemuck::cast_slice(shard.solid));
    for (i, p) in solid.pages.iter().enumerate() {
        let mut page = [0; SLOT];
        solid
            .unpack(
                i,
                &shard.solid_pages[p.offset as usize..][..p.stored as usize],
                &mut page,
            )
            .unwrap();
        data.extend_from_slice(&page);
    }
    fs::write("target-rapier/data.bin", bytemuck::cast_slice(&data)).unwrap();
    DATA.set(data);
    println!("{name} fixed bytes {}", load());
    let mut times = vec![];
    for _ in 0..7 {
        let start = Instant::now();
        for i in 0..FRAMES {
            walk(i);
        }
        times.push(start.elapsed().as_secs_f64() * 1e6 / FRAMES as f64);
    }
    times.sort_by(f64::total_cmp);
    println!("native median mean {:.2} us/frame", times[3]);
    let r = RUN.take().unwrap();
    println!(
        "start {} end {} {:?}",
        r.start,
        r.walker.eyes(),
        r.walker.counts
    );
    fs::write("target-rapier/frames.bin", bytemuck::cast_slice(&r.frames)).unwrap();
}
