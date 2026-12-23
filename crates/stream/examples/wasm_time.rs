//! The brain inside WebAssembly, timed from outside by `wasm_time.mjs`, which also says how
//! to build it. The imitation host runs between the timed calls.

use stream::sim::flight::{self, Camera, FRAME};
use stream::sim::host::{Host, Net};
use stream::sim::model::World;
use stream::{Brain, Config, FrameInput};

pub struct Run {
    world: World,
    brain: Brain,
    host: Host,
    cam: Camera,
    input: FrameInput,
    now: f64,
}

fn frame(r: &mut Run) {
    r.now += FRAME;
    r.host.deliver(&mut r.brain, &r.world, r.now);
    let surface = r.world.surface(&r.cam.pos);
    r.cam.step(surface);
    r.input = FrameInput {
        cam: r.cam.pos,
        vel: r.cam.vel,
        surface,
        now: r.now,
        gpu_done: r.host.gpu_done(r.brain.frame + 1),
        pose_bytes: 24_000,
        jump: r.cam.jumped,
    };
}

/// Makes a run and hands out its address. `which` is the flight's place in the list.
#[unsafe(no_mangle)]
pub extern "C" fn start(which: u32) -> *mut Run {
    let world = World::all_different(40, 81, 650);
    let brain = Brain::new(Config::laptop(), &world).unwrap_or_else(|_| std::process::abort());
    let host = Host::new(Net::local(), &brain, 7);
    let cam = Camera::new(&flight::all()[which as usize]);
    Box::into_raw(Box::new(Run {
        world,
        brain,
        host,
        cam,
        input: FrameInput::default(),
        now: 1.0,
    }))
}

/// The host's half of a frame. Returns 1 when the flight is over.
///
/// # Safety
/// `run` must come from [`start`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn before(run: *mut Run) -> u32 {
    let r = unsafe { &mut *run };
    frame(r);
    u32::from(r.cam.done)
}

/// The part to time.
///
/// # Safety
/// `run` must come from [`start`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn update(run: *mut Run) {
    let r = unsafe { &mut *run };
    r.brain.update(&r.input);
}

/// The host carries out the orders. Returns the pages needed.
///
/// # Safety
/// `run` must come from [`start`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn after(run: *mut Run) -> u32 {
    let r = unsafe { &mut *run };
    r.host.obey(&mut r.brain, &r.input);
    r.brain.stats.pages_needed
}
