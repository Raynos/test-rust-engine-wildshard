//! Crates and barrels, where the server has them. As on a page, whoever pushes moves them here at once, and then they
//! go over to where the server says they are. In each cell they lie elsewhere, so each has its own.

use crate::bot::Bot;
use crate::data::World;
use glam::{Quat, Vec3};
use net::PITCH;
use touch::{Lie, Near, Pusher, Strewn, Told, Touch, Tumble};

/// Metres from a thing within which the server lets somebody push it.
const REACH: f32 = 2.5;
/// Metres to each side of whoever pushes, and up and down, in which the ground is fetched.
const GROUND: Vec3 = Vec3::new(2.5, 4.0, 2.5);
const _: () = assert!(PITCH == format::GROUND_CELL);

struct Yard {
    cell: [i32; 2],
    strewn: Strewn,
    tumble: Box<Tumble>,
}

/// Those of the cells in which bots are.
#[derive(Default)]
pub struct Yards(Vec<Yard>);

impl Yards {
    /// Puts the things of a cell where they are now, as long as `f` runs.
    pub fn with<R>(
        &mut self,
        world: &World,
        touch: &mut Touch,
        cell: [i32; 2],
        f: impl FnOnce(&mut Touch) -> R,
    ) -> R {
        let has = world
            .kind(cell)
            .is_some_and(|k| !world.kinds[k].spots.crates.is_empty());
        if !has {
            return f(touch);
        }
        let yard = self.yard(cell);
        yard.strewn.swap(touch);
        let out = f(touch);
        yard.strewn.swap(touch);
        out
    }

    fn yard(&mut self, cell: [i32; 2]) -> &mut Yard {
        let k = self.0.iter().position(|y| y.cell == cell);
        let k = k.unwrap_or_else(|| {
            self.0.push(Yard {
                cell,
                strewn: Strewn::default(),
                tumble: Box::default(),
            });
            self.0.len() - 1
        });
        &mut self.0[k]
    }

    /// Cells that nobody is in any more are forgotten: the server tells all again.
    pub fn keep(&mut self, cells: &[[i32; 2]]) {
        self.0.retain(|y| cells.contains(&y.cell));
    }

    /// Where all things of a cell are, by their number: none where there are none.
    pub fn places(&self, world: &World, touch: &Touch, cell: [i32; 2]) -> Vec<Vec3> {
        let Some(kind) = world.kind(cell) else {
            return Vec::new();
        };
        let mut all = world.kinds[kind].spots.crates.clone();
        let yard = self.0.iter().find(|y| y.cell == cell);
        for (thing, lies, _) in yard.iter().flat_map(|y| y.strewn.each()) {
            // What is on a lift counts from that.
            let place = lies.and_then(|l| touch.lies(kind as u32, &l));
            if let (Some(to), Some((at, _))) = (all.get_mut(thing), place) {
                *to = at;
            }
        }
        all
    }

    /// One moment of a cell in which `bots` are. `told`: the server's clock in milliseconds and what one of them has
    /// heard. `now`: milliseconds, by the clock that they tell the server.
    #[allow(clippy::too_many_arguments, reason = "one place calls it")]
    pub fn go(
        &mut self,
        world: &World,
        touch: &mut Touch,
        cell: [i32; 2],
        bots: &mut [&mut Bot],
        told: Option<(f64, &[net::Yard])>,
        now: f64,
        dt: f32,
    ) {
        let places = self.places(world, touch, cell);
        let Some(kind) = world.kind(cell).filter(|_| !places.is_empty()) else {
            return;
        };
        let near = [Near {
            zone: kind as u32,
            at: Vec3::ZERO,
        }];
        let mut who = Vec::new();
        for b in bots.iter_mut() {
            let (feet, going, rides, on) = b.body.pushes();
            let is_near = places.iter().any(|p| p.distance(feet) < REACH + 0.4);
            b.body.goes = is_near.then_some([going.x, going.z]);
            if is_near {
                who.push(Pusher {
                    on,
                    ..Pusher::of(feet, going, rides)
                });
            }
        }
        let yard = self.yard(cell);
        yard.strewn.swap(touch);
        let tumble = &mut yard.tumble;
        match told {
            Some((time, yards)) => {
                if let Some(y) = yards.iter().find(|y| y.cell() == Some(cell)) {
                    let lies = |l: net::Lies| Lie {
                        on: l.on.map(u16::from),
                        at: l.at.into(),
                        turn: Quat::from_array(l.turn),
                    };
                    let told = y.seen(time).map(|s| Told {
                        thing: s.number,
                        late: Some(lies(s.late)),
                        last: Some(lies(s.last)),
                        moves: s.moves,
                    });
                    tumble.follow(touch, kind as u32, told, y.yours(), now, dt, &|_, _| false);
                }
            }
            None => tumble.alone(),
        }
        if !who.is_empty() || tumble.counts()[1] > 0 {
            let moving: Vec<Vec3> = tumble.moving().collect();
            for at in who.iter().map(|w| w.feet).chain(moving) {
                world.fetch(touch, &near, at, Vec3::ZERO, GROUND);
            }
            if who.is_empty() {
                who.push(Pusher::looks_on(
                    bots.first().map_or(Vec3::ZERO, |b| b.body.feet()),
                ));
            }
            tumble.step(touch, &near, &who, None, dt);
        }
        // Nobody here draws.
        tumble.shown();
        yard.strewn.swap(touch);
    }
}
