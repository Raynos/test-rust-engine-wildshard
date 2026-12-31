//! Somebody on foot, on a board or on a mount: the page's walker and rider on the same solid shapes, moved the way
//! that `client::feet::Feet` moves the player.

use crate::data::{PITCH, World};
use client::camera::WorldPos;
use client::params::Choice;
use client::people::Me;
use client::steeds::Steed;
use glam::Vec3;
use net::Stance;
use std::task::Poll;
use touch::{Body as Shape, EYES, GetsOff, Mount, Near, On, Rider, TALL, Touch, Walker, Wish};

/// Seconds that it goes on for at once, at most: the walker does no more.
pub const MOST: f32 = 0.1;
const HEAD: f32 = 0.3;
/// Metres a second that somebody on foot pushes with, as on a page.
const WALKS: f32 = 4.0;

/// Metres that somebody may get further in a moment.
const REACH: f32 = 1.5;
/// Metres a second of somebody who runs where nobody sees it.
const RUNS: f32 = 6.5;
/// Before it touches the ground again, so much of that has to be here, in metres to each side, and up and down.
const GROUND: Vec3 = Vec3::new(3.0, 5.0, 3.0);

/// So many steps of the search for a place to get off at once, and it begins again so many metres farther on.
const LOOKS: u32 = 32;
const RIDES_OFF: f32 = 1.0;
/// Seconds until somebody who found no room to get off looks for it again.
const ROOM: f32 = 2.0;

/// The ground is so far above or below a known way at most.
const UP: f32 = 1.2;
const DOWN: f32 = 1.5;

pub struct Body {
    pub cell: [i32; 2],
    near: Vec<Near>,
    walker: Walker,
    rider: Option<Rider>,
    /// What it wants to ride.
    pub mount: Option<&'static Mount>,
    /// It looks for room to get off, and seconds until it does so again.
    search: Option<GetsOff>,
    waits: f32,
    /// Where it looks while it stands still.
    pub looks: f32,
    turned: f32,
    /// Metres a second that it means to go on foot.
    going: Vec3,
    pub goes: Option<[f32; 2]>,
    is_new: bool,
    /// Counts of walkers and riders that are no more.
    old: [u32; 2],
    /// Nobody is near enough to see how it moves.
    pub is_far: bool,
    /// Where it is going right now, for as long as it glides, and how fast it does.
    pub to: Option<Vec3>,
    glides: Option<Vec3>,
}

impl Body {
    pub fn new(cell: [i32; 2], feet: Vec3) -> Body {
        Body {
            cell,
            near: Vec::new(),
            walker: Walker::new(feet + Vec3::Y * EYES, Vec3::ZERO),
            rider: None,
            mount: None,
            search: None,
            waits: 0.0,
            looks: 0.0,
            turned: 0.0,
            going: Vec3::ZERO,
            goes: None,
            is_new: true,
            old: [0; 2],
            is_far: false,
            to: None,
            glides: None,
        }
    }

    /// It begins on a known way, and touches the ground once that is here.
    pub fn on_way(mut self) -> Body {
        self.glides = Some(Vec3::ZERO);
        self
    }

    pub fn feet(&self) -> Vec3 {
        self.rider
            .as_ref()
            .map_or(self.walker.feet(), |r| r.ground())
    }
    /// What others are told: a board hovers, and whoever stands on it does too.
    fn soles(&self) -> Vec3 {
        let on_board = self.rider.as_ref().filter(|r| !r.mount().has_body);
        on_board.map_or(self.feet(), |r| r.feet())
    }
    /// It moves along its way without touching anything.
    pub fn glides(&self) -> bool {
        self.glides.is_some()
    }
    pub fn velocity(&self) -> Vec3 {
        if let Some(v) = self.glides {
            return v;
        }
        self.rider
            .as_ref()
            .map_or(self.walker.velocity(), |r| r.velocity())
    }
    pub fn rides(&self) -> bool {
        self.rider.is_some()
    }
    pub fn stands(&self) -> bool {
        self.glides()
            || match &self.rider {
                Some(r) => r.rides(),
                None => self.walker.stands_on().is_some(),
            }
    }
    pub fn climbs(&self) -> bool {
        self.rider.is_none() && self.walker.climbing().is_some()
    }
    pub fn swims(&self) -> bool {
        self.rider.is_none() && self.walker.swims().is_some()
    }
    /// Its feet, how fast it means to go, whether it rides, and the number of the lift that it is on: for what it
    /// pushes.
    pub fn pushes(&self) -> (Vec3, Vec3, bool, Option<u16>) {
        let on = |on: Option<On>| on.filter(|on| !on.is_ship()).map(|on| on.number() as u16);
        match &self.rider {
            Some(r) => (r.feet(), r.velocity(), true, on(r.rides_on())),
            None => (
                self.walker.feet(),
                self.going,
                false,
                on(self.walker.rides_on()),
            ),
        }
    }
    /// Something that moves carries it.
    pub fn is_carried(&self) -> bool {
        match &self.rider {
            Some(r) => r.rides_on().is_some(),
            None => self.walker.rides_on().is_some(),
        }
    }
    /// How often it was put back after a fall, and after it got nowhere in a hole.
    pub fn put_back(&self) -> [u32; 2] {
        let all = [Some(self.walker.counts), self.rider.map(|r| r.counts)];
        let mut sum = self.old;
        for c in all.into_iter().flatten() {
            sum = [sum[0] + c.rescued, sum[1] + c.freed];
        }
        sum
    }

    fn change_mount(&mut self, touch: &Touch) {
        let near = &self.near[..];
        if let Some(r) = self.rider.filter(|r| self.mount != Some(r.mount())) {
            let place = match self.glides {
                Some(_) => Some((r.eyes(), r.velocity())),
                None if self.waits > 0.0 => return,
                None => {
                    let begun = self.search.take();
                    let begun = begun.filter(|s| s.from().distance(r.feet()) < RIDES_OFF);
                    let mut search = begun.unwrap_or_else(|| GetsOff::of(&r));
                    match (0..LOOKS).find_map(|_| match search.go(touch, near) {
                        Poll::Ready(found) => Some(found),
                        Poll::Pending => None,
                    }) {
                        Some(found) => found,
                        None => {
                            self.search = Some(search);
                            return;
                        }
                    }
                }
            };
            self.search = None;
            let Some((eyes, velocity)) = place else {
                // No room: it rides on, and tries again elsewhere.
                self.waits = ROOM;
                return;
            };
            let counts = self.walker.counts;
            self.old = [self.old[0] + r.counts.rescued, self.old[1] + r.counts.freed];
            self.walker = Walker::new(eyes, velocity)
                .with_home(r.home())
                .with_ride(r.ride());
            self.walker.counts = counts;
            self.rider = None;
        }
        if let Some(mount) = self.mount.filter(|_| self.rider.is_none()) {
            let w = &self.walker;
            let mut feet = w.feet();
            if mount.has_body {
                // Up into the saddle, as far as there is room.
                let way = Vec3::Y * mount.hovers;
                let hit = touch.sweep(
                    near,
                    &Shape::ball(HEAD),
                    feet + Vec3::Y * (TALL - HEAD),
                    way,
                );
                feet += way * hit.map_or(1.0, |h| (h.part - 0.05).max(0.0));
            }
            let rider = Rider::on(mount, feet, w.velocity(), self.looks);
            self.rider = Some(rider.with_home(w.home()).with_ride(w.ride()));
        }
    }

    /// Whether it may glide from now on, or has to touch the ground again, which has to be here before.
    fn wakes(&mut self, touch: &mut Touch, world: &World) {
        if self.is_far {
            // Not out of the middle of something.
            let free = self.stands() && !self.climbs() && !self.swims() && !self.is_carried();
            if free || self.is_new {
                self.glides.get_or_insert(Vec3::ZERO);
            }
            return;
        }
        if self.glides() {
            let at = self.feet() + Vec3::Y;
            world.fetch(touch, &self.near, at, Vec3::ZERO, GROUND);
            if touch.has(&self.near, at, Vec3::ZERO, GROUND) {
                // Onto what is there: a way cuts corners. Over a hole it glides on.
                let from = self.feet() + Vec3::Y * (UP + HEAD);
                let down = Vec3::NEG_Y * (UP + DOWN);
                if let Some(h) = touch.sweep(&self.near, &Shape::ball(HEAD), from, down) {
                    let by = Vec3::Y * (UP - h.part * (UP + DOWN));
                    self.walker.shift(-by);
                    if let Some(r) = &mut self.rider {
                        r.shift(-by);
                    }
                    (self.glides, self.is_new) = (None, true);
                }
            }
        }
    }

    fn glide(&mut self, touch: &Touch, wish: Wish, dt: f32) {
        self.change_mount(touch);
        let most = match &self.rider {
            Some(r) => r.mount().fastest,
            None if wish.run => RUNS,
            None => WALKS,
        };
        let speed = wish.way.length().min(1.0) * most;
        let to = self.to.unwrap_or(self.feet() + wish.way);
        let by = (to - self.feet()).clamp_length_max(speed * dt);
        self.walker.shift(-by);
        if let Some(r) = &mut self.rider {
            r.shift(-by);
        }
        if by.x.hypot(by.z) > 0.01 {
            self.looks = by.x.atan2(by.z);
        }
        (self.glides, self.turned) = (Some(by / dt.max(1e-3)), 0.0);
        self.settle();
    }

    /// Goes on for `dt` seconds.
    pub fn go(&mut self, touch: &mut Touch, world: &World, wish: Wish, dt: f32) {
        (self.going, self.goes) = (wish.way * WALKS, None);
        self.waits = (self.waits - dt).max(0.0);
        let feet = self.feet();
        world.near(self.cell, feet, &mut self.near);
        self.wakes(touch, world);
        if self.glides() {
            return self.glide(touch, wish, dt);
        }
        // The walker takes no step whose end needs what isn't here, and all steps of a moment come
        // before the next look: so what is within reach of them must be here, too.
        let (at, wide, down) = self.walker.needs();
        match &self.rider {
            Some(r) => {
                let [at, way, wide] = r.needs();
                world.fetch(touch, &self.near, at, way, wide + REACH);
            }
            None => {
                let round = Vec3::splat(wide + REACH);
                world.fetch(touch, &self.near, at, Vec3::Y * -down, round);
                // Whoever was put back and found no ground may wait for a piece that isn't right below them.
                if let Some([at, way, wide]) = self.walker.looks_for() {
                    world.fetch(touch, &self.near, at, way, wide);
                }
            }
        }
        if std::mem::take(&mut self.is_new) {
            self.walker.unstick(touch, &self.near);
        }
        self.change_mount(touch);
        if let Some(r) = &mut self.rider {
            r.go(touch, &self.near, wish, water(world, self.cell, feet), dt);
            self.turned = r.moved_by_it()[0];
            let v = r.velocity();
            if v.x.hypot(v.z) > 0.5 {
                self.looks = r.riding().yaw;
            }
        } else {
            self.walker.go(touch, &self.near, wish, dt);
            self.turned = self.walker.moved_by_it()[0];
            if wish.way.length() > 0.1 {
                self.looks = wish.way.x.atan2(wish.way.z);
            }
        }
        self.looks += self.turned;
        self.settle();
    }

    /// Whoever has left a cell counts from the middle of the next one.
    fn settle(&mut self) {
        let feet = self.feet();
        let over = |v: f32| (v / PITCH).round();
        let by = Vec3::new(over(feet.x), 0.0, over(feet.z));
        if by == Vec3::ZERO {
            return;
        }
        self.cell = [self.cell[0] + by.x as i32, self.cell[1] + by.z as i32];
        self.walker.shift(by * PITCH);
        if let Some(r) = &mut self.rider {
            r.shift(by * PITCH);
        }
        self.search = None;
    }

    /// As others see it, with the zone's hero, who changes at its edge by itself.
    pub fn me(&self, touch: &Touch, waves: Option<Stance>) -> Me {
        let wall = self.walker.climbing().filter(|_| self.rider.is_none());
        let wall = wall.map(|c| c.into.x.atan2(c.into.z));
        let on = match &self.rider {
            Some(r) => r.rides_on(),
            None => self.walker.rides_on(),
        };
        let deck = on.filter(|o| !o.is_ship()).and_then(|on| {
            let (kind, middle) = on.zone();
            let pose = touch.deck(kind, on.number())?;
            Some((on.number() as u16, WorldPos::new(self.cell, middle), pose))
        });
        let walks = self.rider.is_none();
        Me {
            watches: false,
            at: WorldPos::new(self.cell, self.soles()),
            velocity: self.velocity(),
            looks: wall.unwrap_or(self.looks),
            on_ground: self.stands(),
            stance: match self.walker.swims().filter(|_| walks) {
                _ if wall.is_some() => Stance::Climbs,
                Some(true) => Stance::Dives,
                Some(false) => Stance::Swims,
                None if walks && self.walker.glides() => Stance::Glides,
                None if walks && self.walker.jumped_again() => Stance::Again,
                None => waves.unwrap_or(Stance::Plain),
            },
            ride: self
                .rider
                .map(|r| r.riding())
                .map(|r| [r.yaw, r.bank, r.low]),
            steed: self.rider.map(|r| r.mount()).and_then(Steed::on),
            deck,
            left: None,
            turned: self.turned,
            goes: self.goes,
            choice: Choice::Zones,
        }
    }
}

/// The height of the water that a rider is over, or in.
fn water(world: &World, cell: [i32; 2], at: Vec3) -> Option<f32> {
    let water = world.water_of(world.kind(cell)?)?;
    water
        .over(at)
        .or_else(|| water.level(at).filter(|h| *h <= at.y + 0.5))
}
