//! After start-up the brain must never touch the allocator, not even in a crisis.

use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;
use stream::Config;
use stream::sim::flight::{Camera, Rig, jumpy};
use stream::sim::host::Net;
use stream::sim::model::World;

thread_local! {
    static WATCHING: Cell<bool> = const { Cell::new(false) };
    static SEEN: Cell<u32> = const { Cell::new(0) };
}

struct Watch;

fn note() {
    if WATCHING.get() {
        SEEN.set(SEEN.get() + 1);
    }
}

// SAFETY: every call is passed straight to the system allocator.
unsafe impl GlobalAlloc for Watch {
    unsafe fn alloc(&self, l: Layout) -> *mut u8 {
        note();
        unsafe { System.alloc(l) }
    }
    unsafe fn dealloc(&self, p: *mut u8, l: Layout) {
        note();
        unsafe { System.dealloc(p, l) }
    }
    unsafe fn realloc(&self, p: *mut u8, l: Layout, n: usize) -> *mut u8 {
        note();
        unsafe { System.realloc(p, l, n) }
    }
}

#[global_allocator]
static WATCH: Watch = Watch;

fn watched(work: &mut dyn FnMut()) {
    WATCHING.set(true);
    work();
    WATCHING.set(false);
}

#[test]
fn nothing_is_allocated_after_the_start() {
    watched(&mut || drop(std::hint::black_box(vec![1u8; 100])));
    assert_eq!(SEEN.replace(0), 2, "the watch itself works");
    let world = World::nine_kinds(6, 3, false, 650);
    for (name, cfg) in [
        ("roomy", Config::laptop()),
        (
            "few seats",
            Config {
                seats: [12, 6, 3, 4, 2],
                ..Config::laptop()
            },
        ),
        (
            "winners",
            Config {
                winners: true,
                ..Config::laptop()
            },
        ),
        (
            "starved",
            Config {
                page_slots: 3000,
                page_limit: 2500,
                nodes: 3500,
                kid_chunks: 5000,
                tex_chunks: 2000,
                tile_slots: 800,
                tile_limit: 700,
                ..Config::laptop()
            },
        ),
    ] {
        let net = Net {
            lost: 0.02,
            broken: 0.02,
            jitter_s: 0.2,
            ..Net::local()
        };
        let mut rig = Rig::new(cfg, net, &world, 1);
        let mut cam = Camera::new(&jumpy(2, 50, 6));
        for _ in 0..3000 {
            cam.step(world.surface(&cam.pos));
            rig.host.watch_arrivals = Some(watched);
            if cfg.winners {
                let east = |cell: u32, b: &stream::pos::Box3| !cell.is_multiple_of(5) && b[3] > 0.0;
                let hits = stream::check::answer(&rig.brain, &east);
                watched(&mut || rig.brain.won(rig.brain.frame, &hits));
            }
            rig.frame(cam.pos, cam.vel, false, &mut watched);
        }
        assert_eq!(SEEN.replace(0), 0, "{name}: the brain allocated");
        assert!(
            rig.brain.stats.copied_pages > 1000,
            "{name}: {:?}",
            rig.brain.stats
        );
    }
}
