//! Everybody else, drawn: who has whose body, and how fine. The few who are nearest get what one has oneself
//! (`gpu::hero`), all others are drawn in a few calls (`gpu::crowd`), lighter the farther they are. There is room for
//! so many of each and no more, so a crowd costs the same however close it stands. With nobody else there
//! nothing here does anything.

use glam::{Quat, Vec3};
use gpu::crowd::{ASKED, Crowd, Share, Stands};
use gpu::hero::{Part, SEATS};
use hero::{Climb, Hero, Library, Motion, Player, Ride, Saddle, Steps, Walker};
use net::Stance;
use touch::OnWater;

use crate::camera::WorldPos;
use crate::change::{Place, Worn};
use crate::floats::Lift;
use crate::others::{MOST, Other};
use crate::params::Choice;
use crate::steeds::{LIKE_A_HORSE, Steed};
use hero::MOUNTS;
use crate::under::{Moments, Seen, Under};
use crate::who::Who;

/// Bodies like one's own, the lighter ones that come in three levels, and none.
const NEAR: usize = 0;
const GONE: usize = 4;
/// Metres up to which each of the first three is wanted, as one sees with the usual lens.
const OUT: [f32; 3] = [15.0, 32.0, 75.0];
/// The same for whoever rides a mount that has no lighter body yet, as long as there is room.
const RIDERS: f32 = 250.0;
/// So many of each at the most, nearest first. The rest have the lightest.
const ROOM: [usize; 3] = [3, 12, 56];
/// Whoever has a level keeps it a little longer: metres as a part more, and places in the order.
const STAYS: f32 = 1.08;
const STAYS_BY: usize = 1;
/// Places for the nearest: also for those that are on their way out.
pub const PLACES: usize = ROOM[0] + STAYS_BY;
/// Seconds in which one level grows over into the next.
const GROWS: f32 = 0.25;
/// Seconds in which somebody new isn't seen while their hero is on its way. After that the spirit stands in, and
/// the hero comes out of it as a shape of light.
const WAITS: f32 = 5.0;
/// Smaller than so many pixels nobody is drawn.
const PIXELS: f32 = 2.0;
/// Metres from head to foot, and those round a body that must be out of the picture before it isn't drawn.
const TALL: f32 = 1.75;
const ROUND: f32 = 2.5;
/// Metres at which the spots under the feet begin to go, and at which they are gone.
const SPOTS: [f32; 2] = [70.0, 110.0];
/// The usual lens: half of what it sees, up and down, one metre ahead.
const LENS: f32 = 0.5774;

/// From where one looks.
#[derive(Clone, Copy, Debug)]
pub struct Sight {
    pub eye: WorldPos,
    pub turn: Quat,
    pub fov_y: f32,
    /// The picture's size in pixels.
    pub size: [u32; 2],
    /// The eyes of whom the camera follows, from it.
    pub follows: Vec3,
}

/// Metres that the shadow of one of the nearest reaches at the most, as in hero_row.wgsl.
const SHADOW: f32 = 14.0;

/// What is in the picture, as a cone from corner to corner.
#[derive(Clone, Copy, Debug)]
pub struct Cone {
    ahead: Vec3,
    sin: f32,
    cos: f32,
}
impl Sight {
    pub fn cone(&self) -> Cone {
        let half = (self.fov_y / 2.0).tan();
        let wide = half * self.size[0] as f32 / self.size[1].max(1) as f32;
        let (sin, cos) = half.hypot(wide).atan().sin_cos();
        Cone {
            ahead: self.turn * Vec3::NEG_Z,
            sin,
            cos,
        }
    }
}
impl Cone {
    /// Whether anything can be seen of a ball, there from the camera.
    pub fn sees(&self, at: Vec3, radius: f32) -> bool {
        let along = at.dot(self.ahead);
        let aside = (at.length_squared() - along * along).max(0.0).sqrt();
        aside * self.cos - along * self.sin <= radius
    }
    /// The same for one of the nearest, whose shadow may be in the picture without them.
    pub fn sees_near(&self, at: Vec3, to_sun: Vec3, round: f32) -> bool {
        self.sees(at, round) || self.sees(at - to_sun * (SHADOW / 2.0), SHADOW / 2.0 + round)
    }
}

/// What there is of a kind of body: `gpu::crowd::CrowdPainter` has it.
pub struct Kind<'a> {
    pub who: Who,
    pub hero: &'a Hero,
    pub library: &'a Library,
    pub crowd: &'a mut Crowd,
}

/// A kind of mount that is here.
pub struct Herd<'a> {
    pub hero: &'a Hero,
    /// The height of the drawn water at the nearest, by their places, in metres of their cell.
    pub water: [Option<f32>; PLACES],
    /// What draws those that aren't near, once it is there and everybody knows how to sit on them.
    pub far: Option<(Moments<'a>, &'a mut Crowd)>,
}

/// One of the nearest, as `gpu::hero::Stand` wants it.
pub struct Nearest<'a> {
    pub id: u32,
    pub at: WorldPos,
    pub from_camera: Vec3,
    pub yaw: f32,
    pub part: Part,
    pub shows: f32,
    pub player: &'a Player,
    /// On a board, and on a mount.
    pub rides: bool,
    /// `Cone::sees_near` wants it.
    pub round: f32,
    /// The waves have lifted `at` so many metres.
    pub lifted: f32,
}

#[derive(Clone, Debug)]
struct One {
    id: u32,
    /// Where the light of the ground under them is kept.
    light: u32,
    place: Place,
    worn: Option<Worn>,
    /// Seconds without anybody's body.
    waited: f32,
    /// By seat: those that one sees.
    walkers: [Option<Walker>; SEATS],
    level: usize,
    /// The level that comes, and how much of it is there.
    next: Option<(usize, f32)>,
    /// Their place among the nearest.
    near: Option<usize>,
    lit: bool,
    /// They are in this frame's list, there.
    now: Option<Other>,
    /// What they ride, or got off a moment ago.
    steed: Option<&'static Steed>,
    under: Under,
    /// Metres that the waves lift them, swimming or in their boat: the same waves, so nobody jumps who gets in or out.
    lift: Lift,
    floats: f32,
    /// The way that the wind goes in their sail, where that zone has its own.
    wind: Option<[f32; 2]>,
    /// Metres from the eye with the usual lens, and pixels from head to foot.
    off: f32,
    pixels: f32,
}

/// The mount of one of the nearest.
pub struct Mounted<'a> {
    /// Among all kinds of them.
    pub kind: usize,
    pub at: WorldPos,
    pub yaw: f32,
    pub tilt: Quat,
    pub shows: f32,
    pub player: &'a Player,
    pub round: f32,
    /// It floats on water, and the waves have lifted `at` so many metres.
    pub floats: bool,
    pub lifted: f32,
}

/// One of the places for the nearest.
#[derive(Clone, Debug, Default)]
struct Spot {
    taken: bool,
    players: [Option<Player>; SEATS],
}

impl One {
    /// Goes on with the mount under them. `herds`: those that are here, by kind. Returns its saddle.
    fn mount(
        &mut self,
        o: &Other,
        herds: &[Option<Herd>; MOUNTS],
        motion: Motion,
        dt: f32,
    ) -> Option<Saddle> {
        let same = |a: &'static Steed, b: &'static Steed| std::ptr::eq(a, b);
        if let Some(steed) = o.steed
            && !self.steed.is_some_and(|s| same(s, steed))
        {
            (self.steed, self.under) = (Some(steed), Under::default());
            // It was there before, under somebody.
            self.under.shows = o.empty as u8 as f32;
        }
        let steed = self.steed?;
        let herd = herds[steed.number()].as_ref();
        let far = herd.and_then(|h| Some(h.far.as_ref()?.0));
        // Whoever knows nothing of how it goes still says which way it looks.
        let still = Ride {
            yaw: o.yaw,
            bank: 0.0,
            speed: 0.0,
            low: 0.0,
            face: Vec3::Y,
        };
        let rides = (o.steed).map(|_| (o.ride.unwrap_or(still), o.at));
        let trim = self.under.trim(steed.mount, o.yaw, self.wind, dt);
        self.under.nod(o.velocity, dt);
        (self.under).go(
            herd.map(|h| h.hero),
            steed,
            Seen {
                near: self.near.is_some(),
                far,
            },
            rides,
            Motion { trim, ..motion },
            dt,
        )
    }
}

#[derive(Debug)]
pub struct Others {
    /// Who had each seat in the last frame.
    seated: [Option<Who>; SEATS],
    all: Vec<One>,
    near: [Spot; PLACES],
    /// Places for the light that nobody has.
    lights: Vec<u32>,
    /// Who is nearest: places in `all`.
    order: Vec<u16>,
    /// Whose light is next, and whether it is looked for in this frame.
    turn: usize,
    looks: bool,
    /// Somebody still has no light, as all the questions of a frame were taken.
    waits: bool,
}
impl Default for Others {
    fn default() -> Self {
        Self {
            seated: [None; SEATS],
            all: Vec::with_capacity(MOST),
            near: Default::default(),
            lights: (0..MOST as u32).rev().collect(),
            order: Vec::with_capacity(MOST),
            turn: 0,
            looks: false,
            waits: false,
        }
    }
}

/// Not everybody begins with the same foot, or breathes at the same time.
fn own_time(id: u32) -> [f32; 2] {
    let mixed = (id ^ id >> 15).wrapping_mul(0x2c1b_3c6d);
    let mixed = (mixed ^ mixed >> 12).wrapping_mul(0x297a_2d39);
    [mixed & 0xffff, mixed >> 16].map(|v| v as f32 / 65536.0)
}

/// The level for somebody so far away, with so many nearer than them.
fn level_for(now: usize, off: f32, pixels: f32, rank: usize, only_near: bool) -> usize {
    if pixels < PIXELS * if now == GONE { STAYS } else { 1.0 } {
        return GONE;
    }
    let mut most = 0;
    (0..OUT.len())
        .find(|&l| {
            let stays = now <= l;
            most += ROOM[l];
            let out = if only_near && l == NEAR {
                RIDERS
            } else {
                OUT[l]
            };
            off < out * if stays { STAYS } else { 1.0 }
                && rank < most + if stays { STAYS_BY } else { 0 }
        })
        .unwrap_or(OUT.len())
}

impl One {
    /// Metres round them that must be out of the picture before they aren't drawn.
    fn round(&self) -> f32 {
        self.steed.map_or(ROUND, |s| s.round)
    }
    /// How much of a pattern each of its levels has: the finer one always has the first part.
    fn shares(&self) -> [(usize, Share); 2] {
        let all = |l| (l, Share::ALL);
        let Some((next, there)) = self.next else {
            return [all(self.level), all(GONE)];
        };
        let (fine, coarse, part) = if next < self.level {
            (next, self.level, there)
        } else {
            (self.level, next, 1.0 - there)
        };
        let (first, rest) = (
            Share {
                from: 0.0,
                to: part,
            },
            Share {
                from: part,
                to: 1.0,
            },
        );
        [(fine, first), (coarse, rest)]
    }
}

impl Others {
    /// Nobody is here any more, or the card was lost.
    pub fn leave(&mut self) {
        *self = Self::default();
    }
    pub fn is_empty(&self) -> bool {
        self.all.is_empty()
    }

    /// Goes on for `dt` seconds and fills the crowds. `herds`: the mounts that are here, by kind. `takes`: seconds in which one body turns into another.
    /// `sea`: how far the drawn water is over the still one round a swimmer who has that place among the nearest. Every
    /// page has its own waves, so nobody sends theirs: each lays everybody on its own.
    /// `wind`: the way that it goes in sails in a cell, where that zone has its own.
    #[allow(clippy::too_many_arguments)]
    pub fn go(
        &mut self,
        others: &[Other],
        sight: Sight,
        kinds: &mut [Option<Kind>; SEATS],
        herds: &mut [Option<Herd>; MOUNTS],
        hero_of: impl Fn([i32; 2]) -> Option<Who>,
        space_of: impl Fn(WorldPos) -> u32,
        sea: impl Fn(&Other, usize) -> Option<f32>,
        wind: impl Fn([i32; 2]) -> Option<[f32; 2]>,
        dt: f32,
        takes: f32,
    ) {
        for kind in kinds.iter_mut().flatten() {
            kind.crowd.clear();
        }
        for (_, crowd) in herds.iter_mut().flatten().filter_map(|h| h.far.as_mut()) {
            crowd.clear();
        }
        self.sit(kinds);
        self.meet(others);
        self.sort(sight);
        let cone = sight.cone();
        // Whose light is known already is looked at only in every second frame, and not while somebody still has none.
        self.looks = !self.looks && !self.waits;
        self.waits = false;
        let mut asked = 0;
        let order = std::mem::take(&mut self.order);
        for (rank, &i) in order.iter().enumerate() {
            let Self { all, near, .. } = self;
            let one = &mut all[i as usize];
            let Some(mut o) = one.now else { continue };
            // From here on they are where their boat is drawn.
            let off = match o.steed {
                Some(s) if s.mount.water == OnWater::Floats => {
                    let water = |steed: &Steed| herds[steed.number()].as_ref()?.water[one.near?];
                    one.steed.and_then(water).map(|high| high - o.at.pos.y)
                }
                None if o.stance == Stance::Swims => one.near.and_then(|place| sea(&o, place)),
                _ => None,
            };
            one.floats = one.lift.go(off, dt);
            one.wind = o.steed.and_then(|_| wind(o.at.cell));
            one.under.on_waves(one.floats, &one.lift);
            o.at = o.at.moved(Vec3::Y * one.floats);
            one.now = Some(o);
            one.wear(&o, kinds, &hero_of, dt, takes);
            let Some(worn) = one.worn else { continue };
            one.grow(rank, near, herds, dt);
            one.step(&o, kinds, herds, near, dt);
            // Out of the picture nobody is drawn, but they go on.
            let from_camera = o.at.from(sight.eye);
            if !cone.sees(from_camera, one.round()) {
                continue;
            }
            let shares = one.shares();
            let near_part = shares.iter().find(|s| s.0 == NEAR).map_or(0.0, |s| s.1.to);
            if o.shows <= 0.0
                || near_part >= 1.0
                || shares.iter().all(|s| s.0 == NEAR || s.0 == GONE)
            {
                continue;
            }
            let dark = 1.0 - ((one.off - SPOTS[0]) / (SPOTS[1] - SPOTS[0])).clamp(0.0, 1.0);
            // Everybody whose light isn't known yet, and then in turns.
            let ask = !one.lit || (self.looks && (rank + MOST - self.turn) % MOST < ASKED);
            // Whoever fades has a part of the pattern less.
            let shows = o.shows.clamp(0.0, 1.0);
            for (k, kind) in kinds.iter_mut().enumerate() {
                let (Some(w), Some(kind)) = (&one.walkers[k], kind) else {
                    continue;
                };
                let Some(part) = worn.part(kind.who) else {
                    continue;
                };
                let rides = w.steps.rides();
                let yaw = if rides || w.steps.sits() {
                    w.steps.yaw()
                } else {
                    o.yaw
                };
                let moved = Quat::from_rotation_y(yaw) * w.moves();
                let row = kind.crowd.add(&Stands {
                    feet: o.at.pos + moved,
                    from_camera: from_camera + moved,
                    yaw,
                    space: space_of(o.at),
                    part,
                    turn: w.turn(),
                    board: rides.then(|| w.board()),
                    moments: w.mix().list(),
                });
                let Some(row) = row else { continue };
                for (level, share) in shares {
                    if level != NEAR && level != GONE {
                        let board = rides && part.board;
                        kind.crowd
                            .draw(row, one.light, level - 1, share.of(shows), board);
                    }
                }
                let on_foot = 1.0 - one.under.carries();
                let dark = dark * part.shade * (1.0 - near_part) * shows * on_foot;
                if dark > 0.0 {
                    kind.crowd.spot(row, one.light, dark);
                }
                if ask && part.shade >= 0.5 && asked < ASKED {
                    asked += kind.crowd.ask(row, one.light, !one.lit) as usize;
                    one.lit = true;
                }
            }
            self.waits |= !one.lit && asked == ASKED;
            let herd = one.steed.and_then(|s| herds[s.number()].as_mut());
            if let Some((_, crowd)) = herd.and_then(|h| h.far.as_mut())
                && let (Some(w), Some((at, yaw))) = (&one.under.walker, one.under.stands)
            {
                let row = crowd.add(&Stands {
                    feet: at.pos,
                    from_camera: at.from(sight.eye),
                    yaw,
                    space: space_of(at),
                    part: Part::ALL,
                    turn: one.under.tilt,
                    board: None,
                    moments: w.mix().list(),
                });
                let Some(row) = row else { continue };
                if o.empty && ask && asked < ASKED {
                    asked += crowd.ask(row, one.light, !one.lit) as usize;
                    one.lit = true;
                }
                let shows = shows * one.under.shows;
                for (level, share) in shares {
                    if level != NEAR && level != GONE {
                        crowd.draw(row, one.light, level - 1, share.of(shows), false);
                    }
                }
                let dark = dark * (1.0 - near_part) * shows;
                if dark > 0.0 {
                    crowd.spot(row, one.light, dark);
                }
            }
        }
        self.order = order;
        if self.looks {
            self.turn = (self.turn + ASKED) % self.all.len().next_multiple_of(ASKED).max(ASKED);
        }
    }

    /// Those that are near enough to be like oneself: their place, the seat of their body, and where they stand.
    pub fn nearest(&self, eye: WorldPos, mut each: impl FnMut(usize, usize, Nearest)) {
        for one in &self.all {
            let (Some(o), Some(worn), Some(place)) = (one.now, one.worn, one.near) else {
                continue;
            };
            let Some(share) = one.shares().iter().find(|s| s.0 == NEAR).map(|s| s.1) else {
                continue;
            };
            for (k, who) in self.seated.iter().enumerate() {
                let player = self.near[place].players[k].as_ref();
                let walker = one.walkers[k].as_ref();
                let part = who.and_then(|who| worn.part(who));
                let (Some(part), Some(player), Some(w)) = (part, player, walker) else {
                    continue;
                };
                let rides = w.steps.rides();
                // Their shadow is in their mount's.
                let part = Part {
                    shade: part.shade * (1.0 - one.under.carries()),
                    ..part
                };
                each(
                    place,
                    k,
                    Nearest {
                        id: one.id,
                        at: o.at,
                        from_camera: o.at.from(eye),
                        yaw: if rides || w.steps.sits() {
                            w.steps.yaw()
                        } else {
                            o.yaw
                        },
                        part,
                        shows: share.to * o.shows.clamp(0.0, 1.0),
                        player,
                        rides,
                        round: one.round(),
                        lifted: one.floats,
                    },
                );
            }
        }
    }

    /// What those ride: their place, and where it stands.
    pub fn mounts(&self, mut each: impl FnMut(usize, Mounted)) {
        for one in &self.all {
            let (Some(o), Some(place)) = (one.now, one.near) else {
                continue;
            };
            let One { steed, under, .. } = one;
            let share = one.shares().iter().find(|s| s.0 == NEAR).map(|s| s.1.to);
            if let (Some(share), Some(steed)) = (share, steed)
                && let (Some(player), Some((at, yaw))) = (&under.player, under.stands)
            {
                let mounted = Mounted {
                    kind: steed.number(),
                    at,
                    yaw,
                    tilt: under.tilt,
                    shows: share * under.shows * o.shows.clamp(0.0, 1.0),
                    player,
                    round: steed.round,
                    floats: steed.mount.water == OnWater::Floats,
                    lifted: under.floats,
                };
                each(place, mounted);
            }
        }
    }

    /// Whoever had the body of somebody who gave up their seat has none for this moment.
    fn sit(&mut self, kinds: &[Option<Kind>; SEATS]) {
        let seated = kinds.each_ref().map(|k| k.as_ref().map(|k| k.who));
        for k in (0..SEATS).filter(|&k| seated[k] != self.seated[k]) {
            self.all.iter_mut().for_each(|one| one.walkers[k] = None);
            self.near.iter_mut().for_each(|s| s.players[k] = None);
        }
        self.seated = seated;
    }

    /// All light is asked for again.
    pub fn in_the_dark(&mut self) {
        self.all.iter_mut().for_each(|one| one.lit = false);
    }

    /// Who came, who is still here, and who has gone.
    fn meet(&mut self, others: &[Other]) {
        self.all.iter_mut().for_each(|one| one.now = None);
        for (i, o) in others.iter().enumerate().take(MOST) {
            if o.choice == Choice::Nobody {
                continue;
            }
            // Mostly the list has the same order as in the last frame.
            let same = self.all.get(i).is_some_and(|one| one.id == o.id);
            let at = if same {
                Some(i)
            } else {
                self.all.iter().position(|one| one.id == o.id)
            };
            if let Some(at) = at {
                self.all[at].now = Some(*o);
                continue;
            }
            // Whoever has gone makes room first.
            if self.lights.is_empty() {
                let gone = |one: &One| !others.iter().any(|o| o.id == one.id);
                self.part(gone);
            }
            if let Some(light) = self.lights.pop() {
                self.all.push(One {
                    id: o.id,
                    light,
                    place: Place::default(),
                    worn: None,
                    waited: 0.0,
                    walkers: Default::default(),
                    level: GONE,
                    next: None,
                    near: None,
                    lit: false,
                    now: Some(*o),
                    steed: None,
                    under: Under::default(),
                    lift: Lift::default(),
                    floats: 0.0,
                    wind: None,
                    off: 0.0,
                    pixels: 0.0,
                });
            }
        }
        self.part(|one| one.now.is_none());
    }
    fn part(&mut self, gone: impl Fn(&One) -> bool) {
        let Self {
            all, near, lights, ..
        } = self;
        all.retain(|one| {
            let stays = !gone(one);
            if !stays {
                lights.push(one.light);
                if let Some(place) = one.near {
                    near[place] = Spot::default();
                }
            }
            stays
        });
    }

    fn sort(&mut self, sight: Sight) {
        let half = (sight.fov_y / 2.0).tan();
        let pixels = sight.size[1] as f32 * TALL / (2.0 * half);
        self.order.clear();
        for (i, one) in self.all.iter_mut().enumerate() {
            let Some(o) = one.now else { continue };
            let metres = o.at.from(sight.eye).length().max(0.1);
            // What is twice as large as a horse is seen as well from twice as far.
            let large = o.steed.map_or(1.0, |s| s.round / LIKE_A_HORSE);
            (one.off, one.pixels) = (metres * half / LENS / large, pixels * large / metres);
            self.order.push(i as u16);
        }
        let all = &self.all;
        self.order
            .sort_unstable_by(|&a, &b| all[a as usize].off.total_cmp(&all[b as usize].off));
    }
}

impl One {
    /// Whose body they have, or into whose they turn.
    fn wear(
        &mut self,
        o: &Other,
        kinds: &[Option<Kind>; SEATS],
        hero_of: impl Fn([i32; 2]) -> Option<Who>,
        dt: f32,
        takes: f32,
    ) {
        let wanted = match o.choice {
            Choice::Always(who) => who,
            _ => self.place.who(o.at, self.worn.is_none(), hero_of),
        };
        let here = |who: Who| kinds.iter().flatten().any(|k| k.who == who);
        match &mut self.worn {
            Some(worn) => {
                if !worn.go(wanted, here, dt, takes) {
                    self.worn = None;
                }
            }
            // Of a ship that nobody steers no body is seen.
            None if o.empty || here(wanted) || self.waited >= WAITS => {
                self.worn = Worn::new(wanted, here)
            }
            None => self.waited += dt,
        }
    }

    /// The level that is wanted now, and how it grows over.
    fn grow(
        &mut self,
        rank: usize,
        near: &mut [Spot; PLACES],
        herds: &[Option<Herd>; MOUNTS],
        dt: f32,
    ) {
        if let Some((next, there)) = &mut self.next {
            *there += dt / GROWS;
            if *there < 1.0 {
                return;
            }
            (self.level, self.next) = (*next, None);
            if self.level != NEAR
                && let Some(place) = self.near.take()
            {
                near[place] = Spot::default();
            }
            return;
        }
        let first = self.walkers.iter().all(Option::is_none) && self.under.is_gone();
        let steed = self.now.and_then(|o| o.steed);
        let only_near = steed.is_some_and(|s| {
            let herd = herds[s.number()].as_ref();
            herd.is_some_and(|h| h.far.is_none())
        });
        let mut to = level_for(self.level, self.off, self.pixels, rank, only_near);
        if to == self.level {
            return;
        }
        if to == NEAR {
            // If all places are still taken, a moment later.
            match near.iter().position(|s| !s.taken) {
                Some(place) => {
                    near[place].taken = true;
                    self.near = Some(place);
                }
                None => to = NEAR + 1,
            }
        }
        // Whoever was waited for doesn't jump into the picture.
        if first && self.waited == 0.0 {
            self.level = to;
        } else if to != self.level {
            self.next = Some((to, 0.0));
        }
    }

    /// Goes on in every body that one sees of them.
    fn step(
        &mut self,
        o: &Other,
        kinds: &[Option<Kind>; SEATS],
        herds: &[Option<Herd>; MOUNTS],
        near: &mut [Spot; PLACES],
        dt: f32,
    ) {
        let Some(worn) = self.worn else { return };
        let mut motion = Motion {
            velocity: o.velocity,
            on_ground: o.on_ground,
            waves: o.waves,
            ..Default::default()
        };
        let saddle = self.mount(o, herds, motion, dt);
        if o.empty {
            return;
        }
        let mut spot = self.near.map(|place| &mut near[place]);
        match o.stance {
            // `Other::waves` says it.
            Stance::Plain | Stance::Waves => {}
            Stance::Again => motion.again = true,
            Stance::Glides => motion.glides = true,
            Stance::Climbs => motion.climb = Some(Climb::reaches(o.yaw)),
            Stance::Swims => motion.swims = Some(false),
            Stance::Dives => motion.swims = Some(true),
        }
        // Until their mount is here they are on foot.
        (motion.sits, motion.ride) = (saddle, o.ride.filter(|_| o.steed.is_none()));
        for (k, kind) in kinds.iter().enumerate() {
            let Some(kind) = kind.as_ref().filter(|kind| worn.part(kind.who).is_some()) else {
                self.walkers[k] = None;
                if let Some(spot) = &mut spot {
                    spot.players[k] = None;
                }
                continue;
            };
            if self.walkers[k].is_none() {
                let mut was = self.walkers.iter().zip(kinds);
                let was = was.find_map(|(w, of)| Some((w.as_ref()?, of.as_ref()?.library)));
                self.walkers[k] = Some(match was {
                    Some((was, library)) => was.becomes(library, kind.hero, kind.library),
                    None => {
                        let [seconds, strides] = own_time(self.id);
                        Walker::new(Steps::new(kind.hero, o.yaw).ahead(seconds * 14.0, strides))
                    }
                });
            }
            let Some(walker) = &mut self.walkers[k] else {
                continue;
            };
            walker.on = self.steed.map(Steed::number);
            let recipe = walker.go(kind.hero, kind.library, motion, dt);
            if let Some(spot) = &mut spot {
                let player = spot.players[k]
                    .get_or_insert_with(|| Player::at(kind.hero, walker.steps.clone()));
                player.show(kind.hero, &recipe);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::change::TAKES;
    use gpu::crowd::level_of;

    const POST: &[u8] = include_bytes!("../../hero/tests/post.wshero");
    const DT: f32 = 1.0 / 60.0;

    fn sight() -> Sight {
        Sight {
            eye: WorldPos::new([0, 0], Vec3::new(0.0, 1.7, 0.0)),
            turn: Quat::IDENTITY,
            fov_y: 60.0_f32.to_radians(),
            size: [1920, 1080],
            follows: Vec3::ZERO,
        }
    }
    fn person(id: u32, at: Vec3) -> Other {
        Other {
            id,
            choice: Choice::Zones,
            at: WorldPos::new([0, 0], at),
            velocity: Vec3::ZERO,
            yaw: 0.0,
            on_ground: true,
            stance: Default::default(),
            waves: None,
            name: None,
            steed: None,
            ride: None,
            empty: false,
            shows: 1.0,
        }
    }

    /// Both kinds, with the same small body.
    struct Two {
        hero: Hero,
        library: Library,
        crowds: [Crowd; 2],
        people: Others,
    }
    impl Two {
        fn new() -> Self {
            let hero = Hero::read(POST).unwrap();
            Self {
                library: Library::new(&hero, 8),
                hero,
                crowds: Default::default(),
                people: Others::default(),
            }
        }
        fn go(&mut self, others: &[Other], frames: usize) {
            for _ in 0..frames {
                let [a, b] = &mut self.crowds;
                let kind = |who, crowd| {
                    Some(Kind {
                        who,
                        hero: &self.hero,
                        library: &self.library,
                        crowd,
                    })
                };
                let east = |cell: [i32; 2]| (cell == [1, 0]).then_some(Who::ROOK);
                let kinds = &mut [kind(Who::SPIRIT, a), kind(Who::ROOK, b), None];
                self.people.go(
                    others,
                    sight(),
                    kinds,
                    &mut Default::default(),
                    east,
                    |_| 0,
                    |_, _| None,
                    |_| None,
                    DT,
                    TAKES,
                );
            }
        }
        /// How many bodies are drawn in each level, the nearest first.
        fn levels(&self) -> [usize; 4] {
            let mut n = [0; 4];
            self.people.nearest(sight().eye, |_, _, _| n[NEAR] += 1);
            for c in &self.crowds {
                for (i, list) in c.order(&mut Vec::new()).iter().enumerate() {
                    if let Some((false, level)) = level_of(i) {
                        n[level] += list.len();
                    }
                }
            }
            n
        }
    }

    /// The first picture of somebody else was once a shape of light: the spirit, turning into them.
    #[test]
    fn whoever_is_new_comes_as_themselves_or_a_little_later_as_the_spirit() {
        let hero = Hero::read(POST).unwrap();
        let library = Library::new(&hero, 8);
        // The seconds after which their hero is here, and who is seen after so many frames.
        let seen = |comes: f32, frames: usize| {
            let (mut people, mut crowds) =
                (Others::default(), [Crowd::default(), Crowd::default()]);
            let mut one = person(1, Vec3::new(0.0, 0.0, -20.0));
            one.choice = Choice::Always(Who::ROOK);
            let mut light = false;
            for i in 0..frames {
                let [a, b] = &mut crowds;
                let kind = |who, crowd| Kind {
                    who,
                    hero: &hero,
                    library: &library,
                    crowd,
                };
                let rook = (i as f32 * DT >= comes).then(|| kind(Who::ROOK, b));
                let kinds = &mut [Some(kind(Who::SPIRIT, a)), rook, None];
                let herds = &mut Default::default();
                people.go(
                    &[one],
                    sight(),
                    kinds,
                    herds,
                    |_| None,
                    |_| 0,
                    |_, _| None,
                    |_| None,
                    DT,
                    TAKES,
                );
                light |= people.all[0]
                    .worn
                    .is_some_and(|w| w.part(Who::SPIRIT).is_some());
            }
            (people.all[0].worn.map(|w| w.who()), light)
        };
        assert_eq!(seen(0.0, 1), (Some(Who::ROOK), false));
        assert_eq!(seen(2.0, 60), (None, false));
        assert_eq!(seen(2.0, 180), (Some(Who::ROOK), false));
        assert_eq!(seen(60.0, 330), (Some(Who::SPIRIT), true));
        assert_eq!(seen(6.0, 420), (Some(Who::ROOK), true));
    }

    #[test]
    fn the_farther_the_lighter_and_at_last_nobody() {
        let mut t = Two::new();
        for (metres, want) in [
            (5.0, [1, 0, 0, 0]),
            (20.0, [0, 1, 0, 0]),
            (50.0, [0, 0, 1, 0]),
            (300.0, [0, 0, 0, 1]),
            (900.0, [0, 0, 0, 0]),
        ] {
            t.people.leave();
            t.go(&[person(1, Vec3::new(0.0, 0.0, -metres))], 1);
            assert_eq!(t.levels(), want, "{metres} m");
        }
        // Behind one there is nobody to draw.
        t.people.leave();
        t.go(&[person(1, Vec3::new(0.0, 0.0, 30.0))], 1);
        assert_eq!(t.levels(), [0; 4]);
    }

    #[test]
    fn a_crowd_costs_the_same_however_close_it_stands() {
        let mut t = Two::new();
        for apart in [0.4, 1.5, 4.0] {
            let all: Vec<_> = (0..MOST as u32 + 50)
                .map(|i| {
                    let (x, z) = ((i % 16) as f32 - 7.5, (i / 16) as f32 + 3.0);
                    person(i + 1, Vec3::new(x * apart, 0.0, -z * apart))
                })
                .collect();
            t.go(&all, 60);
            let n = t.levels();
            assert!(n.iter().sum::<usize>() <= MOST, "{n:?}");
            assert!(n[0] <= PLACES, "{n:?}");
            assert!(n[1] <= ROOM[1] + PLACES && n[2] <= ROOM[2] + 2, "{n:?}");
        }
    }

    #[test]
    fn one_level_grows_over_into_the_next_and_not_to_and_fro() {
        let mut t = Two::new();
        let at = |z: f32| [person(1, Vec3::new(0.0, 0.0, -z))];
        t.go(&at(14.9), 1);
        assert_eq!(t.levels(), [1, 0, 0, 0]);
        // Just past the line it stays, and farther out both are there for a moment.
        t.go(&at(15.5), 30);
        assert_eq!(t.levels(), [1, 0, 0, 0]);
        t.go(&at(17.0), 5);
        assert_eq!(t.levels(), [1, 1, 0, 0]);
        let [near, far] = t.people.all[0].shares();
        assert_eq!((near.0, far.0), (0, 1));
        assert!(near.1.to == far.1.from && near.1.from == 0.0 && far.1.to == 1.0);
        t.go(&at(17.0), 20);
        assert_eq!(t.levels(), [0, 1, 0, 0]);
        t.go(&at(15.5), 30);
        assert_eq!(t.levels(), [0, 1, 0, 0]);
        t.go(&at(14.0), 30);
        assert_eq!(t.levels(), [1, 0, 0, 0]);
    }

    #[test]
    fn places_and_light_go_to_the_next_when_somebody_leaves() {
        let mut t = Two::new();
        for round in 0..20 {
            let all: Vec<_> = (0..MOST as u32)
                .map(|i| {
                    let z = 3.0 + i as f32 * 0.3;
                    person(1 + i + round * 150, Vec3::new(0.0, 0.0, -z))
                })
                .collect();
            t.go(&all, 20);
            assert_eq!(t.people.all.len(), MOST);
            let mut lights: Vec<_> = t.people.all.iter().map(|o| o.light).collect();
            lights.sort_unstable();
            lights.dedup();
            assert_eq!(lights.len(), MOST);
        }
        assert!(t.levels()[0] > 0);
        t.go(&[], 1);
        assert!(t.people.is_empty() && t.people.lights.len() == MOST);
        assert!(t.people.near.iter().all(|s| !s.taken));
        assert_eq!(t.levels(), [0; 4]);
    }

    #[test]
    fn others_change_at_the_edge_too_and_have_both_bodies_meanwhile() {
        let mut t = Two::new();
        let edge = gpu::rows::CELL_METRES - crate::change::EDGE;
        let at = |x: f32| {
            let mut o = person(1, Vec3::ZERO);
            o.at = WorldPos::new([0, 0], Vec3::new(x, 0.0, -20.0));
            o
        };
        let bodies = |t: &Two| [0, 1].map(|k| t.crowds[k].rows().len());
        let mut there = |x: f32, frames| {
            let mut s = sight();
            s.eye = WorldPos::new([0, 0], Vec3::new(edge, 1.7, 0.0));
            for _ in 0..frames {
                let [a, b] = &mut t.crowds;
                let kind = |who, crowd| {
                    Some(Kind {
                        who,
                        hero: &t.hero,
                        library: &t.library,
                        crowd,
                    })
                };
                let east = |cell: [i32; 2]| (cell == [1, 0]).then_some(Who::ROOK);
                let kinds = &mut [kind(Who::SPIRIT, a), kind(Who::ROOK, b), None];
                t.people.go(
                    &[at(x)],
                    s,
                    kinds,
                    &mut Default::default(),
                    east,
                    |_| 0,
                    |_, _| None,
                    |_| None,
                    DT,
                    TAKES,
                );
            }
            bodies(&t)
        };
        assert_eq!(there(edge - 8.0, 5), [1, 0]);
        assert_eq!(there(edge + 8.0, 5), [1, 1]);
        assert_eq!(there(edge + 8.0, 30), [0, 1]);
        assert_eq!(there(edge - 8.0, 60), [1, 0]);
    }

    #[test]
    fn a_seat_that_goes_to_somebody_else_leaves_nobody_without_a_body() {
        let mut t = Two::new();
        let mut one = person(1, Vec3::new(0.0, 0.0, -20.0));
        one.choice = Choice::Always(Who::ROOK);
        t.go(&[one], 3);
        assert_eq!([0, 1].map(|k| t.crowds[k].rows().len()), [0, 1]);
        // Somebody who has no seat is the spirit until they have one.
        let mut go = |who, frames| {
            for _ in 0..frames {
                let [a, b] = &mut t.crowds;
                let kind = |who, crowd| Kind {
                    who,
                    hero: &t.hero,
                    library: &t.library,
                    crowd,
                };
                let kinds = &mut [Some(kind(Who::SPIRIT, a)), Some(kind(who, b)), None];
                (t.people).go(
                    &[one],
                    sight(),
                    kinds,
                    &mut Default::default(),
                    |_| None,
                    |_| 0,
                    |_, _| None,
                    |_| None,
                    DT,
                    TAKES,
                );
            }
            [0, 1].map(|k| t.crowds[k].rows().len())
        };
        assert_eq!(go(Who::made_up(9), 1), [1, 0]);
        assert_eq!(go(Who::made_up(9), 60), [1, 0]);
        assert_eq!(go(Who::ROOK, 5), [1, 1]);
        assert_eq!(go(Who::ROOK, 60), [0, 1]);
    }

    #[test]
    fn whoever_fades_is_there_in_a_part_and_then_not_at_all() {
        let mut t = Two::new();
        let mut one = person(1, Vec3::new(0.0, 0.0, -5.0));
        one.shows = 0.5;
        t.go(&[one], 1);
        let shown = |t: &Two| {
            let mut n = 0.0;
            t.people.nearest(sight().eye, |_, _, one| n = one.shows);
            n
        };
        assert_eq!(shown(&t), 0.5);
        one = person(2, Vec3::new(0.0, 0.0, -20.0));
        one.shows = 0.0;
        t.go(&[one], 1);
        assert_eq!(t.levels(), [0; 4]);
        one.shows = 0.1;
        t.go(&[one], 1);
        assert_eq!(t.levels(), [0, 1, 0, 0]);
    }

    /// What speed alone doesn't tell is told: somebody at an edge reaches up instead of falling, and a diver lies in
    /// the water.
    #[test]
    fn what_a_body_does_is_seen_from_afar() {
        let seen = |stance| {
            let mut t = Two::new();
            let one = Other {
                on_ground: false,
                velocity: Vec3::new(0.0, -2.0, 3.0),
                stance,
                ..person(1, Vec3::new(0.0, 0.0, -30.0))
            };
            t.go(&[one], 60);
            let body = t.people.all[0].walkers.iter().flatten().next().unwrap();
            (body.mix().list()[0].which, body.turn())
        };
        let (falls, upright) = seen(Stance::Plain);
        assert_ne!(seen(Stance::Climbs).0, falls);
        let lies = seen(Stance::Dives).1.angle_between(upright);
        assert!(lies > 0.3, "{lies}");
    }

    /// Once only boats went up and down: whoever swam beside one hung in the air over a trough.
    #[test]
    fn a_swimmer_goes_up_and_down_with_the_waves_that_this_page_draws() {
        let mut t = Two::new();
        let mut stands = |stance, off: Option<f32>, metres: f32| {
            let one = Other {
                stance,
                on_ground: false,
                ..person(1, Vec3::new(0.0, 0.0, -metres))
            };
            // Waves let go within two seconds.
            for _ in 0..150 {
                let [a, b] = &mut t.crowds;
                let kind = |who, crowd| Kind {
                    who,
                    hero: &t.hero,
                    library: &t.library,
                    crowd,
                };
                let kinds = &mut [Some(kind(Who::SPIRIT, a)), Some(kind(Who::ROOK, b)), None];
                let herds = &mut Default::default();
                let sea = |_: &Other, _: usize| off;
                (t.people).go(
                    &[one],
                    sight(),
                    kinds,
                    herds,
                    |_| None,
                    |_| 0,
                    sea,
                    |_| None,
                    DT,
                    TAKES,
                );
            }
            let mut seen = None;
            (t.people).nearest(sight().eye, |_, _, n| seen = Some([n.at.pos.y, n.lifted]));
            seen
        };
        for off in [-0.6, 0.4] {
            let [y, lifted] = stands(Stance::Swims, Some(off), 5.0).unwrap();
            assert!((y - off).abs() < 1e-3 && lifted == y, "{y} {lifted}");
        }
        // Under the water, on the ground, and where nobody knows of any, they are where they say.
        assert_eq!(stands(Stance::Dives, Some(0.4), 5.0), Some([0.0; 2]));
        assert_eq!(stands(Stance::Plain, Some(0.4), 5.0), Some([0.0; 2]));
        assert_eq!(stands(Stance::Swims, None, 5.0), Some([0.0; 2]));
    }

    /// The card says only for the nearest how high their water is. A boat that jumps up a wave when it becomes one of
    /// them would be worse than one that stands still.
    #[test]
    fn whoever_becomes_one_of_the_nearest_gets_onto_the_waves_softly() {
        const HIGH: f32 = 0.7;
        let (boat, mut t) = (mount("boat"), Two::new());
        let steed = Steed::numbered(2);
        assert!(steed.is_some_and(|s| s.mount.water == OnWater::Floats));
        let (mut was, mut most) = ([None::<f32>; 5], 0.0f32);
        let mut stand = |metres: [f32; 5], sails: bool, seconds: f32| {
            for _ in 0..(seconds / DT) as usize {
                let all: [Other; 5] = std::array::from_fn(|i| Other {
                    stance: if sails { Stance::Plain } else { Stance::Swims },
                    steed: steed.filter(|_| sails),
                    ..person(i as u32, Vec3::new(i as f32, 0.0, -metres[i]))
                });
                let [a, b] = &mut t.crowds;
                let kind = |who, crowd| Kind {
                    who,
                    hero: &t.hero,
                    library: &t.library,
                    crowd,
                };
                let kinds = &mut [Some(kind(Who::SPIRIT, a)), Some(kind(Who::ROOK, b)), None];
                let mut herds: [Option<Herd>; MOUNTS] = Default::default();
                herds[2] = Some(Herd {
                    hero: &boat,
                    water: [Some(HIGH); PLACES],
                    far: None,
                });
                let (herds, sea) = (&mut herds, |_: &Other, _: usize| Some(HIGH));
                (t.people).go(&all, sight(), kinds, herds, |_| None, |_| 0, sea, |_| None, DT, TAKES);
                for one in &t.people.all {
                    let (high, i) = (one.now.unwrap().at.pos.y, one.id as usize);
                    most = most.max((high - was[i].unwrap_or(high)).abs());
                    was[i] = Some(high);
                }
            }
            was.map(|h| (h.unwrap() * 100.0).round() / 100.0)
        };
        assert_eq!(
            stand([3.0, 4.0, 5.0, 9.0, 70.0], false, 3.0),
            [HIGH, HIGH, HIGH, 0.0, 0.0]
        );
        // The fourth comes to the front, and the third goes away.
        assert_eq!(
            stand([3.0, 4.0, 40.0, 2.0, 70.0], false, 3.0),
            [HIGH, HIGH, 0.0, HIGH, 0.0]
        );
        // They get into their boats, and out again.
        let nearest = |all: [f32; 5]| [all[0], all[1], all[3]];
        assert_eq!(
            nearest(stand([3.0, 4.0, 40.0, 2.0, 70.0], true, 3.0)),
            [HIGH; 3]
        );
        assert_eq!(
            nearest(stand([3.0, 4.0, 40.0, 2.0, 70.0], false, 3.0)),
            [HIGH; 3]
        );
        // As fast as a wave of that height goes by itself, and no faster.
        let speed = most / DT;
        assert!((0.5..1.2).contains(&speed), "{speed} m/s");
    }

    /// The mounts aren't in git, and without this one the tests fail.
    fn horse() -> Hero {
        mount("horse")
    }
    fn mount(name: &str) -> Hero {
        let here = concat!(env!("CARGO_MANIFEST_DIR"), "/../../out/heroes");
        let folder = std::env::var("HEROES").unwrap_or_else(|_| here.into());
        let path = format!("{folder}/{name}.wshero");
        let file = std::fs::read(&path).unwrap_or_else(|e| {
            panic!(
                "{path}: {e}. `wshard hero {name}` makes it, or HEROES=<folder> says where it is"
            )
        });
        Hero::read(&file).unwrap()
    }

    #[test]
    fn whoever_rides_sits_on_their_mount_and_it_goes_when_they_get_off() {
        let horse = &horse();
        // How much of a mount is there and how fast it goes, and whether anybody sits, after so many frames.
        let mut t = Two::new();
        let mut after = |other: Other, steeds: &[Option<&Hero>; MOUNTS], frames: usize| {
            for _ in 0..frames {
                let [a, b] = &mut t.crowds;
                let kind = |who, crowd| Kind {
                    who,
                    hero: &t.hero,
                    library: &t.library,
                    crowd,
                };
                let kinds = &mut [Some(kind(Who::SPIRIT, a)), Some(kind(Who::ROOK, b)), None];
                let water = [None; PLACES];
                let herd = |hero| Herd {
                    hero,
                    water,
                    far: None,
                };
                let herds = &mut steeds.map(|hero| hero.map(herd));
                (t.people).go(
                    &[other],
                    sight(),
                    kinds,
                    herds,
                    |_| None,
                    |_| 0,
                    |_, _| None,
                    |_| None,
                    DT,
                    TAKES,
                );
            }
            let (mut mount, mut sits) = (None, false);
            t.people
                .mounts(|_, m| mount = Some((m.kind, m.shows, m.at)));
            for w in t.people.all[0].walkers.iter().flatten() {
                sits |= w.steps.sits();
            }
            (mount, sits)
        };
        let ride = Ride {
            yaw: 0.5,
            bank: 0.0,
            speed: 0.6,
            low: 0.0,
            face: Vec3::Y,
        };
        let rider = Other {
            velocity: Vec3::new(4.0, 0.0, 7.0),
            yaw: 0.5,
            ride: Some(ride),
            steed: Steed::numbered(0),
            ..person(1, Vec3::new(0.0, 0.0, -40.0))
        };
        let mut steeds = [None; MOUNTS];
        assert_eq!(
            after(rider, &steeds, 30),
            (None, false),
            "it isn't here yet"
        );
        steeds[0] = Some(horse);
        let there = Some((0, 1.0, rider.at));
        assert_eq!(after(rider, &steeds, 60), (there, true));
        let gone = Other {
            ride: None,
            empty: false,
            steed: None,
            ..person(1, Vec3::new(1.0, 0.0, -40.0))
        };
        let (mount, sits) = after(gone, &steeds, 10);
        assert!(!sits);
        // It fades where they got off.
        let fades = mount.is_some_and(|m| m.2 == rider.at && (0.2..0.8).contains(&m.1));
        assert!(fades, "{mount:?}");
        assert_eq!(after(gone, &steeds, 30), (None, false));
    }

    #[test]
    fn a_ship_that_nobody_steers_waits_for_nobodys_body() {
        for (empty, there) in [(true, true), (false, false)] {
            let mut t = Two::new();
            let mut one = person(1, Vec3::new(0.0, 0.0, -20.0));
            (one.choice, one.empty) = (Choice::Always(Who::made_up(9)), empty);
            t.go(&[one], 1);
            assert_eq!(t.people.all[0].worn.is_some(), there);
            assert!(t.crowds.iter().all(|c| c.rows().is_empty()));
        }
    }

    /// Once a mount can be drawn as one of many, whoever is far off on one is, and so is it.
    #[test]
    fn far_off_the_mounts_are_a_crowd_too() {
        let horse = horse();
        let mut filling = gpu::crowd::Filling::new(&horse, 8);
        while filling.next(&horse).is_some() {}
        assert_eq!(filling.seats.len(), filling.library.len());
        let mut t = Two::new();
        let idle = hero::Pose::idle(&horse);
        let still = Saddle::of(&horse, &idle, Quat::IDENTITY, 0.0, 0.0).unwrap();
        t.library.seat(&t.hero, 0, &still, &mut Vec::new());
        let mut many = Crowd::default();
        let ride = Ride {
            yaw: 0.0,
            bank: 0.0,
            speed: 0.8,
            low: 0.0,
            face: Vec3::Y,
        };
        // Rows of riders and of mounts, those near, and how high the rider is above the ground.
        let mut after = |metres: f32, frames: usize| {
            let rider = Other {
                velocity: Vec3::new(0.0, 0.0, 9.0),
                ride: Some(ride),
                steed: Steed::numbered(0),
                ..person(1, Vec3::new(0.0, 0.0, -metres))
            };
            for _ in 0..frames {
                let [a, _] = &mut t.crowds;
                let kind = Kind {
                    who: Who::SPIRIT,
                    hero: &t.hero,
                    library: &t.library,
                    crowd: a,
                };
                let moments = Moments {
                    library: &filling.library,
                    seats: &filling.seats,
                };
                let mut herds: [Option<Herd>; MOUNTS] = Default::default();
                herds[0] = Some(Herd {
                    hero: &horse,
                    water: [None; PLACES],
                    far: Some((moments, &mut many)),
                });
                let kinds = &mut [Some(kind), None, None];
                (t.people).go(
                    &[rider],
                    sight(),
                    kinds,
                    &mut herds,
                    |_| None,
                    |_| 0,
                    |_, _| None,
                    |_| None,
                    DT,
                    TAKES,
                );
            }
            let mut near = 0;
            t.people.mounts(|_, _| near += 1);
            let one = t.people.all[0].walkers[0].as_ref().unwrap();
            assert!(one.steps.sits());
            (t.crowds[0].rows().len(), many.rows().len(), near)
        };
        assert_eq!(after(40.0, 60), (1, 1, 0));
        // Coming near, both are there for a moment, and then only the near ones.
        assert_eq!(after(10.0, 5), (1, 1, 1));
        assert_eq!(after(10.0, 30), (0, 0, 1));
        assert_eq!(after(40.0, 30), (1, 1, 0));
    }

    #[test]
    fn a_shadow_can_be_seen_without_whoever_lays_it() {
        let cone = sight().cone();
        let (behind, ahead) = (Vec3::new(0.0, -1.7, 6.0), Vec3::new(0.0, -1.7, -6.0));
        // The sun is low, behind the camera or before it.
        let sun = Vec3::new(0.0, 0.3, 1.0).normalize();
        assert!(!cone.sees(behind, ROUND) && cone.sees(ahead, ROUND));
        assert!(cone.sees_near(behind, sun, ROUND));
        assert!(!cone.sees_near(behind, sun * Vec3::new(1.0, 1.0, -1.0), ROUND));
        assert!(cone.sees_near(ahead, -sun, ROUND));
    }

    #[test]
    fn everybody_has_their_own_time() {
        let mut t = Two::new();
        let all: Vec<_> = (0..40u32)
            .map(|i| {
                let mut o = person(i + 1, Vec3::new(i as f32 * 0.5 - 10.0, 0.0, -30.0));
                o.velocity = Vec3::new(0.0, 0.0, 4.0);
                o
            })
            .collect();
        t.go(&all, 60);
        let first = |o: &One| o.walkers[0].as_ref().unwrap().mix().list()[0];
        let mut moments: Vec<_> = t.people.all.iter().map(|o| first(o).which).collect();
        moments.sort_unstable();
        moments.dedup();
        assert!(moments.len() > 4, "{moments:?}");
    }

    #[test]
    fn light_is_found_for_everybody_and_again() {
        let mut t = Two::new();
        let all: Vec<_> = (0..150u32)
            .map(|i| {
                person(
                    i + 1,
                    Vec3::new((i % 10) as f32 - 5.0, 0.0, -25.0 - i as f32 * 0.4),
                )
            })
            .collect();
        t.go(&all, 1);
        assert_eq!(t.people.all.iter().filter(|o| o.lit).count(), ASKED);
        t.go(&all, 150usize.div_ceil(ASKED) + PLACES);
        assert!(
            t.people
                .all
                .iter()
                .filter(|o| o.level != NEAR)
                .all(|o| o.lit)
        );
    }
}
