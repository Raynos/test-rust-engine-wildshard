//! Flights: a list of points, flown at the speed law, turning on the spot at each one.

use super::host::{Host, Net};
use super::model::World;
use crate::brain::{Brain, Config, FrameInput};
use crate::check::Checker;
use crate::layout::Rng;
use crate::pos::{V3, WorldPos, top_speed};

pub const FRAME: f64 = 1.0 / 120.0;

#[derive(Clone, Copy, Debug)]
pub struct Stop {
    pub at: [f64; 3],
    /// Slower than the speed law allows, if wanted.
    pub cap: f32,
    /// Appear here instead of flying.
    pub jump: bool,
}

#[derive(Clone, Debug)]
pub struct Flight {
    pub name: &'static str,
    pub stops: Vec<Stop>,
    pub laps: u32,
}

fn go(x: f64, y: f64, z: f64) -> Stop {
    Stop {
        at: [x, y, z],
        cap: 1.0e9,
        jump: false,
    }
}

/// Middle of a four-way crossroads, one cell out from the centre.
const CROSS: f64 = 281.25;

pub fn all() -> Vec<Flight> {
    let one = |name, stops| Flight {
        name,
        stops,
        laps: 1,
    };
    let mut v = vec![
        Flight {
            name: "long flight, 3 laps",
            stops: long_lap(),
            laps: 3,
        },
        one(
            "dive from 16 km",
            vec![
                go(20.0, 16_000.0, 20.0),
                go(20.0, 25.0, 20.0),
                go(900.0, 25.0, 20.0),
            ],
        ),
        one(
            "corner dive",
            vec![
                go(CROSS, 16_000.0, CROSS),
                go(CROSS, 20.0, CROSS),
                go(CROSS, 20.0, -900.0),
            ],
        ),
        one(
            "diagonal, 100 m/s",
            vec![go(-3000.0, 30.0, -3000.0), go(3000.0, 30.0, 3000.0)],
        ),
        one(
            "skim then dive",
            vec![
                go(-4000.0, 750.0, -4000.0),
                go(CROSS, 750.0, CROSS),
                go(CROSS, 20.0, CROSS),
                go(1500.0, 20.0, CROSS),
            ],
        ),
    ];
    v.push(one("sudden reversals", reversals()));
    // In and out between the floors of the nine-floor zone at (-1, -1).
    let c = -562.5;
    let mut weave = vec![go(c - 500.0, 20.0, c)];
    for f in 0..9 {
        let (y, side) = (
            f64::from(f) * 54.0 + 25.0,
            if f % 2 == 0 { 1.0 } else { -1.0 },
        );
        weave.push(go(c - 200.0 * side, y, c));
        weave.push(go(c + 200.0 * side, y, c));
    }
    v.push(one("between nine floors", weave));
    v
}

fn long_lap() -> Vec<Stop> {
    vec![
        go(0.0, 60.0, 0.0),
        go(3000.0, 2500.0, 2000.0),
        go(9000.0, 32_000.0, 7000.0),
        go(-12_000.0, 30_000.0, 9000.0),
        go(-14_000.0, 40.0, 11_000.0),
        go(-14_000.0, 40.0, 5000.0),
        go(-9000.0, 3000.0, 1000.0),
        go(-6000.0, 60.0, -2000.0),
        go(-2000.0, 60.0, -9000.0),
        go(4000.0, 9000.0, -14_000.0),
        go(15_000.0, 6000.0, -15_000.0),
        go(16_000.0, 30.0, -12_000.0),
        go(12_500.0, 30.0, -8000.0),
        go(3000.0, 1200.0, -2500.0),
        go(0.0, 60.0, 0.0),
    ]
}

fn reversals() -> Vec<Stop> {
    let mut rng = Rng(5);
    let mut v = vec![go(-600.0, 30.0, 281.0)];
    for k in 0..60 {
        let mut p = v[v.len() - 1].at;
        let far = f64::from(60.0 + rng.unit() * 260.0);
        match k % 3 {
            0 => p[0] += far,
            1 => p[0] -= far * 0.8,
            _ => p[2] += if rng.below(2) == 0 { far } else { -far },
        }
        v.push(go(p[0], p[1], p[2]));
    }
    // The same high up, in the middle of a dive.
    v.push(go(0.0, 6000.0, 0.0));
    for k in 0..12 {
        v.push(go(0.0, if k % 2 == 0 { 2500.0 } else { 3600.0 }, 0.0));
    }
    v
}

/// Random jumps and short random hops.
pub fn jumpy(seed: u64, stops: usize, half: i32) -> Flight {
    let mut rng = Rng(seed);
    let side = f64::from(half) * 562.5;
    let mut v: Vec<Stop> = vec![go(0.0, 100.0, 0.0)];
    for _ in 0..stops {
        let mut r = || f64::from(rng.unit());
        let jump = r() < 0.35;
        let last = v[v.len() - 1].at;
        let high = 10f64.powf(1.0 + r() * 3.7);
        let at = if jump {
            [(r() * 2.0 - 1.0) * side, high, (r() * 2.0 - 1.0) * side]
        } else {
            let far = last[1] + 100.0;
            [
                last[0] + (r() * 2.0 - 1.0) * far,
                (last[1] * (0.3 + r() * 1.5)).max(5.0),
                last[2] + (r() * 2.0 - 1.0) * far,
            ]
        };
        v.push(Stop {
            at,
            cap: 1.0e9,
            jump,
        });
    }
    Flight {
        name: "jumps",
        stops: v,
        laps: 1,
    }
}

/// A camera following a flight.
pub struct Camera {
    stops: Vec<Stop>,
    laps: u32,
    next: usize,
    pub pos: WorldPos,
    pub vel: V3,
    pub jumped: bool,
    pub lap: u32,
    pub done: bool,
}

impl Camera {
    pub fn new(f: &Flight) -> Self {
        Self {
            stops: f.stops.clone(),
            laps: f.laps,
            next: 1,
            pos: WorldPos::from_metres(f.stops[0].at),
            vel: [0.0; 3],
            jumped: false,
            lap: 0,
            done: false,
        }
    }

    pub fn step(&mut self, surface: f32) {
        self.jumped = false;
        if self.done {
            self.vel = [0.0; 3];
            return;
        }
        let stop = self.stops[self.next];
        let target = WorldPos::from_metres(stop.at);
        let to = target.rel(&self.pos);
        let left = crate::pos::len(to);
        let speed = top_speed(surface).min(stop.cap);
        let step = speed * FRAME as f32;
        if stop.jump || left <= step {
            self.jumped = stop.jump;
            self.pos = target;
            self.next += 1;
            if self.next == self.stops.len() {
                self.next = 1;
                self.lap += 1;
                self.done = self.lap == self.laps;
            }
            return;
        }
        let dir = crate::pos::scale(to, 1.0 / left);
        self.vel = crate::pos::scale(dir, speed);
        self.pos = self.pos.moved(crate::pos::scale(dir, step));
    }
}

/// A brain, a host and a clock.
pub struct Rig<'w> {
    pub world: &'w World,
    pub brain: Brain,
    pub host: Host,
    pub checker: Checker,
    pub now: f64,
    /// Seconds from one frame to the next.
    pub step: f64,
    pub pose_bytes: u32,
}

impl<'w> Rig<'w> {
    pub fn new(cfg: Config, net: Net, world: &'w World, seed: u64) -> Self {
        let brain = Brain::new(cfg, world).expect("the world is usable");
        let host = Host::new(net, &brain, seed);
        Self {
            world,
            brain,
            host,
            checker: Checker::default(),
            now: 1.0,
            step: FRAME,
            pose_bytes: 24_000,
        }
    }

    /// One frame. `time` wraps the brain's own work, so it can be timed or watched.
    pub fn frame(
        &mut self,
        pos: WorldPos,
        vel: V3,
        jump: bool,
        time: &mut dyn FnMut(&mut dyn FnMut()),
    ) {
        self.now += self.step;
        self.host.deliver(&mut self.brain, self.world, self.now);
        let input = FrameInput {
            cam: pos,
            vel,
            surface: self.world.surface(&pos),
            now: self.now,
            gpu_done: self.host.gpu_done(self.brain.frame + 1),
            pose_bytes: self.pose_bytes,
            jump,
        };
        let brain = &mut self.brain;
        time(&mut || brain.update(&input));
        self.host.obey(&mut self.brain, &input);
    }

    /// Holds still until everything has loaded and settled. Returns the seconds it took.
    pub fn settle(&mut self, pos: WorldPos, limit_s: f64) -> f64 {
        let from = self.now;
        let mut quiet = 0;
        while quiet < 60 && self.now - from < limit_s {
            self.frame(pos, [0.0; 3], false, &mut |f| f());
            let s = &self.brain.stats;
            let busy = s.queued + s.in_flight + s.easing + s.cut_left + s.want_left;
            quiet = if busy == 0 { quiet + 1 } else { 0 };
        }
        self.now - from
    }

    pub fn check(&mut self) -> Result<(), String> {
        self.checker
            .picture(&self.brain, &self.host.gpu, self.world)
    }
}
