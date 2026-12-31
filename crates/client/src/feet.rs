//! How the camera moves among solid things: through them, along them, or on foot. The
//! shapes come through the loader, after what the picture needs, and stay in `touch`.

use std::task::Poll;

use format::GROUND_CELL;
use format::solid::SLOT;
use glam::{Quat, Vec3};
use touch::mover::Pose;
use touch::{
    ADRIFT, Ask, AtHome, Body, Carries, Climbing, Door, EYES, GetsOff, Hit, Lie, Loose, Mount, Near, On,
    OnWater, Pusher, Rider, Riding, Stats, Stop, TALL, Told, Touch, Tumble, Walker, Water, Winds, Wish,
};

use crate::camera::WorldPos;
use crate::crowd::Sight;
use crate::layout::Place;
use crate::others::Other;
use crate::steeds::{Spot, Steed, ride_of};
use crate::waiting::REACH;

/// The flying camera is a ball this large, in metres.
const BALL: Body = Body::ball(0.5);
/// The own cell and those around it.
const CELLS: usize = 9;
/// Answers under way at once: while the picture still loads, for who flies and for who is on foot or on a ride, and
/// when it is there or somebody waits for them. With one at a time, who runs is faster than the ground: each answer of
/// a server far away takes a third of a second.
const BUSY: [u32; 2] = [1, 4];
const CALM: u32 = 6;
const WAITED_FOR: u32 = 16;

/// In each picture so many milliseconds go into the search for a place to get off, and what was begun is ended.
const LOOKS_MS: f64 = 2.0;
/// Whoever has ridden on so many metres meanwhile doesn't get off any more.
const RIDES_OFF: f32 = 1.0;

/// How it stands with somebody who wants to get off.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Leaves {
    /// They look for room, and still ride.
    Looks,
    /// They have got off.
    Off,
    /// There is no room. They still ride.
    NoRoom,
    /// They have ridden on instead.
    RodeOn,
}

/// Is told of a copy that has moved: its kind of zone, the placements that draw it, its place and its turn.
type Show<'a> = dyn FnMut(u32, &[[u32; 3]], Vec3, Quat) + 'a;

/// How the camera moves.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Way {
    #[default]
    Noclip,
    /// Flying, but not through anything.
    Solid,
    Walking,
}

/// What the page may say about the solid shapes here.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Known {
    #[default]
    Loading,
    /// This zone has none.
    Nothing,
    Here,
}

/// A request's ticket: the highest bit, the kind of zone, and a page + 1, or 0 for tables.
pub const TICKET: u32 = 1 << 31;
/// In a ticket: the page's own inhabitants have asked, and not the player's feet.
pub const FOLK: u32 = 1 << 30;

/// What the player reads while they wait for solid shapes, by `Way`. `refused`: the server has asked for a pause, and
/// that can take minutes. `glass`: a phone has no keys, but the buttons of `web/touch.js`, and those have names. Two short
/// lines are all the room there.
pub fn waits_for(way: u32, refused: bool, glass: bool) -> &'static str {
    match (way, refused, glass) {
        (0, false, _) => "Noclip goes off as soon as the solid shapes are here.",
        (0, true, _) => {
            "The server has asked us to slow down. Noclip goes off as soon as the solid shapes are here."
        }
        (1, false, false) => "The solid shapes ahead are still loading. N flies on through them.",
        (1, false, true) => "The solid shapes ahead are still loading. Noclip in the menu flies on.",
        (1, true, false) => {
            "The server has asked us to slow down, so the solid shapes ahead come later. N flies on through them."
        }
        (1, true, true) => {
            "The server has asked us to slow down. Noclip in the menu flies on."
        }
        (_, false, false) => {
            "The ground here is still loading. You go on as soon as it is here. F flies on."
        }
        (_, false, true) => {
            "The ground here is still loading. FLY flies on."
        }
        (_, true, false) => {
            "The server has asked us to slow down, so the ground here comes later. You go on as soon as it is here. F flies on."
        }
        (_, true, true) => {
            "The server has asked us to slow down. FLY flies on."
        }
    }
}

/// What they read who hang in the air because there is nothing to stand on, and nothing on its way.
pub fn no_ground(glass: bool) -> &'static str {
    if glass { "There is no ground here. FLY flies on." } else { "There is no ground here. F flies on." }
}

pub fn ticket(ask: Ask) -> u32 {
    let (zone, page) = match ask {
        Ask::Tables { zone } => (zone, 0),
        Ask::Page { zone, page } => (zone, page + 1),
    };
    TICKET | zone << 16 | page
}
pub fn ask_of(ticket: u32) -> Ask {
    let zone = (ticket & !(TICKET | FOLK)) >> 16;
    match ticket & 0xffff {
        0 => Ask::Tables { zone },
        page => Ask::Page {
            zone,
            page: page - 1,
        },
    }
}

/// Metres from which nobody sees a crate go, how long its shadow gets, and the part of its distance by which it may come
/// into the picture until the next frame.
const SEEN_TO: f32 = 250.0;
const SHADOW: f32 = 4.0;
const TURNS: f32 = 0.2;

/// Metres from the end of the world at which the board stops, and who is on foot.
const SHY: f32 = 0.6;
/// And what flies.
const WIDE: f32 = 4.0;
/// What flies finds its place in shapes that are here so far round whoever calls it.
const ROOM: f32 = 12.0;

/// The deck of one's own ship by number, for `On::number`, and those of others from the second on: with the last bits
/// of `Other::id`. Those of zones are lower.
pub const OWN_SHIP: u16 = u16::MAX;
const IDS: u32 = 0x1fff;
/// Water over the feet of somebody that is too deep to stand in, and from which they are under it, in metres. As in
/// `touch::swim`.
const DEEP: [f32; 2] = [1.25, 2.55];
/// Who is so many metres over water, on a board or in the air, is on it. And over the ground, no higher than so many.
const OVER_WATER: f32 = 3.0;
const HIGH: f32 = 12.0;
/// Seconds under water after which what goes over land and water lets its rider swim. Coming down hard it only dips in.
const DIPS: f32 = 0.25;
/// And seconds after which what swims under water lets its rider go, who steers it on into the shallows.
const BEACHES: f32 = 0.5;
/// And nobody waits longer than so many seconds to know whether they are in water.
const NO_LONGER: f32 = 6.0;
/// Seconds of holding down at the sea's lower end before a mount under water lets its rider through.
const THROUGH: f32 = 0.7;
/// So near to a ship that they have left, in metres, its helm is theirs again. From further off it is called.
const HELM: f32 = 6.0;
/// Others' ships are solid this near.
const NEAR_BY: f32 = 60.0;

/// By which number everybody knows the ship of somebody.
pub fn ship_of(id: u32) -> u16 {
    net::ship_of(net::Id((id & IDS) as u16))
}
fn deck_of(ship: &Rider) -> Pose {
    let ride = ride_of(ship.riding());
    Steed::on(ship.mount()).map_or(Pose::NONE, |s| s.deck(ship.ground(), &ride))
}

/// Whether enough is here to say if a mount can come. What floats says it at once.
fn has_round(touch: &Touch, near: &[Near], mount: &Mount, feet: Vec3) -> bool {
    mount.flies.is_none() || touch.has(near, feet, Vec3::ZERO, Vec3::splat(ROOM))
}

/// How far one may walk or ride from the middle of the zone: to its border on a side where there is no other.
fn ends(touch: &Touch, near: &[Near]) -> [Vec3; 2] {
    let end = |way: Vec3| {
        let next = near.iter().find(|n| n.at == way * GROUND_CELL);
        let open = next.is_some_and(|n| touch.has_shapes(n.zone) != Some(false));
        if open {
            f32::INFINITY
        } else {
            GROUND_CELL * 0.5 - SHY
        }
    };
    [
        -Vec3::new(end(-Vec3::X), 0.0, end(-Vec3::Z)),
        Vec3::new(end(Vec3::X), 0.0, end(Vec3::Z)),
    ]
}

/// Whether somebody stands at one of these ends and wants to go on over it.
fn wants_out(at: Vec3, way: Vec3, [low, high]: [Vec3; 2]) -> bool {
    let near = 0.01;
    [0, 2]
        .iter()
        .any(|&i| way[i] > 0.1 && at[i] > high[i] - near || way[i] < -0.1 && at[i] < low[i] + near)
}

/// Seconds after which what couldn't be had is asked for again.
const AGAIN: f32 = 5.0;
/// Metres a second, over the ground, that somebody keeps who flew and now is on foot.
const RUNS: f32 = 10.0;
/// The pace at which somebody pushes things.
const WALKS: f32 = 4.0;
/// Half as wide as somebody's box, in metres.
const HEAD: f32 = 0.3;
/// Metres below somebody in the air from which the shapes are asked for first.
const DROP: f32 = 300.0;
/// Metres round somebody in which shapes are fetched ahead: once the picture is complete, and until then. All of it has to fit into
/// the store, or it loads the same pages again and again: a dense city has up to 2,400 within 200 m and 1,155 within 150, and there is
/// room for 1,696. `rounds` in crates/physics/examples counts it for a zone.
const AROUND: f32 = 150.0;
const NEAR: f32 = 50.0;
/// Who flies lower and slower than this may soon want to walk: so many shapes at a time are fetched ahead,
/// from so far round them.
const LOW: f32 = 150.0;
/// The first while the picture still loads.
const SLOW: [f32; 2] = [20.0, 60.0];
const QUIET: u32 = 2;
const UNDER: f32 = 3.0;
/// Pages kept of what is fetched ahead, 16 KiB each.
const KEPT: usize = 128;
/// Seconds of waiting that nobody needs to be told of.
const SHORT: f32 = 0.3;
/// Seconds after which they read what they wait for.
const LONG: f32 = 1.0;

/// See `Feet::own`.
struct Own {
    zone: u32,
    /// The mounts that are at home there.
    mounts: Vec<AtHome>,
    /// The way that its wind goes in sails.
    blows: Option<[f32; 2]>,
}

#[derive(Default)]
pub struct Feet {
    /// 32 MB, made when it is first needed and kept from then on.
    touch: Option<Box<Touch>>,
    /// The things that somebody pushes, once there are any.
    tumble: Option<Box<Tumble>>,
    /// Metres a second along x and z that somebody means to go who has such a thing beside them.
    pushes: Option<[f32; 2]>,
    /// The way that somebody on foot means to go, and the height of the water they are in or over.
    goes: Vec3,
    water: Option<f32>,
    /// How it moves now.
    pub way: Way,
    /// How it is meant to. Noclip only goes off once the shapes round the camera are here.
    wish: Way,
    walker: Option<Walker>,
    /// On the hoverboard or the horse, in place of the walker, as soon as `mount` says so and it has found its feet.
    rider: Option<Rider>,
    mount: Option<&'static Mount>,
    /// Where the one waits that they have called, and the way it looks. And whether they got on it there just now.
    waiting: Option<(WorldPos, f32)>,
    took: bool,
    /// The ship that they have left. It comes to rest, and hovers there until they take its helm or call another.
    ship: Option<Rider>,
    /// Radians: where they looked in the last `walk`.
    looks: f32,
    /// The time last set.
    clock: f64,
    /// What the winds of a kind of zone say that somebody asks for outside of a walk.
    own: Vec<Own>,
    /// What was called finds no water or no room here any more.
    strands: bool,
    /// Seconds that they have held down where their mount lets them through the sea's lower end.
    sinks: f32,
    /// What has no place under water has been there for so many seconds.
    dips: f32,
    beaches: f32,
    /// It isn't known yet where water is, for so many seconds. None: it is, or nobody has said.
    dry_for: Option<f32>,
    /// They look for a place to get off, and how that stands after the last step.
    search: Option<GetsOff>,
    leaves: Option<(Leaves, &'static Mount)>,
    /// Zones round `cell`, whose middle all places count from.
    near: [Near; CELLS],
    count: usize,
    cell: Option<[i32; 2]>,
    /// Where it left the camera. Anywhere else, somebody has put it there.
    left_at: Option<WorldPos>,
    /// Whether everything round the camera had arrived the last time.
    ready: bool,
    /// It is inside something, and moves freely until it is out.
    free: bool,
    under_way: u32,
    /// What the flying camera is held for: a place, and how far round it.
    ahead: Option<(Vec3, f32)>,
    /// It was held in the last frame.
    holds: bool,
    /// Seconds it was held of late, and whether that is worth saying.
    waited: f32,
    waits: bool,
    /// The same for what they read of: shapes that aren't here yet, and no ground at all.
    reads: [(f32, bool); 2],
    /// Seconds since what couldn't be had was asked for again.
    since: f32,
    /// The end of the world stopped them in the last `walk`.
    ended: bool,
    /// Radians and metres upwards by which a lift or a ship moved them in the last `walk`.
    moved: [f32; 2],
    /// Times it was held for want of ground, and put back after a fall, on earlier walks.
    held: u32,
    rescued: u32,
}

impl Feet {
    /// Makes room for the shapes, unless they won't be used.
    pub fn set(&mut self, way: Way, eyes: WorldPos, velocity: Vec3) {
        if way == self.wish {
            return;
        }
        self.wish = way;
        self.way = if way == Way::Walking {
            way
        } else {
            Way::Noclip
        };
        (self.left_at, self.ahead) = (None, None);
        (self.search, self.leaves) = (None, None);
        (self.holds, self.waited, self.waits) = (false, 0.0, false);
        self.reads = Default::default();
        let of = [
            self.walker.take().map(|w| w.counts),
            self.rider.take().map(|r| r.counts),
        ];
        for counts in of.into_iter().flatten() {
            self.held += counts.held;
            self.rescued += counts.rescued;
        }
        self.lose_ship();
        if way == Way::Noclip {
            return;
        }
        self.touch.get_or_insert_with(|| Box::new(Touch::new()));
        if way == Way::Walking {
            // Whoever flew falls from here: they don't rise first, nor go on further than a run would.
            let level = velocity.with_y(0.0).clamp_length_max(RUNS);
            let velocity = level.with_y(velocity.y.min(0.0));
            self.walker = Some(Walker::new(eyes.pos, velocity));
            self.cell = Some(eyes.cell);
            self.count = 0;
        }
    }

    /// The doors of the zone they walk in, and its middle.
    pub fn doors(&self) -> Option<(&[Door], WorldPos)> {
        let (w, cell) = (self.walker.as_ref()?, self.cell?);
        let near = &self.near[..self.count];
        let (doors, middle) = self.touch.as_ref()?.doors(near, w.feet())?;
        Some((doors, WorldPos::new(cell, middle)))
    }
    /// The stop of a lift that they wait at, or on whose deck they stand while it rests.
    pub fn lift(&self) -> Option<(WorldPos, Stop)> {
        let (w, cell) = (self.walker.as_ref()?, self.cell?);
        let stop = (self.touch.as_ref()?).stop_at(&self.near[..self.count], w.feet())?;
        Some((WorldPos::new(cell, stop.at), stop))
    }
    /// Whoever walks stands with their eyes there from now on, and falls back to nowhere they were before. Not for
    /// somebody on a ride. False: nobody walks.
    pub fn put_at(&mut self, eyes: WorldPos) -> bool {
        let Some(w) = &mut self.walker else {
            return false;
        };
        let counts = w.counts;
        *w = Walker::new(eyes.pos, Vec3::ZERO);
        w.counts = counts;
        self.left_at = Some(eyes);
        self.ahead = None;
        if self.cell != Some(eyes.cell) {
            (self.cell, self.count) = (Some(eyes.cell), 0);
        }
        true
    }

    /// On foot: onto the hoverboard or the horse, or off it.
    pub fn mount(&mut self, on: Option<&'static Mount>) {
        self.strands &= on == self.mount;
        self.mount = on;
    }
    /// The one that they call waits there, and looks that way: they get on it where it is. None: it comes to them.
    pub fn gets_on_at(&mut self, waiting: Option<(WorldPos, f32)>) {
        self.waiting = waiting;
    }
    /// In the last `walk` they got on one that had waited for them.
    pub fn took(&self) -> bool {
        self.took
    }
    fn lose_ship(&mut self) {
        self.ship = None;
        if let Some(touch) = &mut self.touch {
            touch.keep_ships(|n| n != OWN_SHIP);
        }
    }
    /// The ship that they have left: what it is, its feet, how it goes, and metres a second.
    pub fn left_ship(&self) -> Option<(&'static Mount, WorldPos, Riding, Vec3)> {
        let s = self.ship.as_ref()?;
        let at = WorldPos::new(self.cell?, s.ground());
        Some((s.mount(), at, s.riding(), s.velocity()))
    }
    /// The deck of their own ship, with them or without, in metres of a cell.
    pub fn own_deck(&self, cell: [i32; 2]) -> Option<Pose> {
        let steers = |r: &&Rider| r.mount().has_deck();
        let ship = (self.rider.as_ref().filter(steers)).or(self.ship.as_ref())?;
        let pose = deck_of(ship);
        let at = WorldPos::new(self.cell?, pose.pos);
        let pos = at.from(WorldPos::new(cell, Vec3::ZERO));
        Some(Pose { pos, ..pose })
    }
    /// Where the ships of others are in this frame: one stands on those, too.
    pub fn put_ships(&mut self, others: &[Other]) {
        let (Some(touch), Some(cell)) = (&mut self.touch, self.cell) else {
            return;
        };
        let middle = WorldPos::new(cell, Vec3::ZERO);
        let here = self.walker.map_or(Vec3::ZERO, |w| w.feet());
        let ship = |o: &Other| {
            let steed = o.steed.filter(|s| s.has_deck())?;
            let at = o.at.from(middle);
            let near = at.distance_squared(here) < NEAR_BY * NEAR_BY;
            near.then_some((ship_of(o.id), steed.deck(at, &o.ride?)))
        };
        let has = |n: u16| others.iter().filter_map(ship).any(|s| s.0 == n);
        touch.keep_ships(|n| n == OWN_SHIP || has(n));
        for (number, pose) in others.iter().filter_map(ship) {
            touch.put_ship(number, self.clock, pose);
        }
    }
    /// They are near enough to the helm of the ship that they have left.
    fn is_at_helm(&self, mount: &Mount) -> bool {
        let near = |s: &Rider| {
            let feet = self.walker.map(|w| w.feet());
            s.mount() == mount && feet.is_some_and(|f| f.distance(s.feet()) < HELM)
        };
        self.ship.as_ref().is_some_and(near)
    }
    /// Where somebody is whose eyes are there, for what they may ride. None: what is under them
    /// isn't here yet.
    pub fn spot(&self, eyes: WorldPos) -> Option<Spot> {
        let near = &self.near[..self.count];
        let feet = eyes.from(self.middle()) - Vec3::Y * EYES;
        if self.dives() {
            return Some(Spot::Under);
        }
        let touch = self.touch.as_ref()?;
        let falls = |far: f32| {
            let (from, way) = (feet + Vec3::Y * EYES, Vec3::NEG_Y * (far + EYES));
            touch.sweep(near, &Body::ball(HEAD), from, way).is_none()
        };
        if let Some(deep) = touch.under_water(near, feet) {
            return Some(match deep {
                d if d > DEEP[1] => Spot::Under,
                d if self.swims().is_some() || d > DEEP[0] && !self.stands() => Spot::Water,
                _ => Spot::Land,
            });
        }
        // Over water, with nothing between that one could stand on.
        let over = touch.water_at(near, feet).map(|[_, high]| feet.y - high);
        if over.is_some_and(|o| (0.0..OVER_WATER).contains(&o) && falls(o + 1.0)) {
            return Some(Spot::Water);
        }
        if self.stands() {
            return Some(Spot::Land);
        }
        let below = Vec3::new(1.0, HIGH / 2.0, 1.0);
        let known = touch.has(near, feet - Vec3::Y * below.y, Vec3::ZERO, below);
        known.then(|| if falls(HIGH) { Spot::Air } else { Spot::Land })
    }
    /// Knows the zones round a place from now on, also while nothing solid matters.
    pub fn look(&mut self, places: &[Place], at: WorldPos) {
        self.touch.get_or_insert_with(|| Box::new(Touch::new()));
        self.look_round(places, at);
    }
    /// Whether it is known where water is. Until then whoever is in the air waits there: they might be in it.
    pub fn knows_water(&mut self, is_known: bool) {
        self.dry_for = (!is_known).then(|| self.dry_for.unwrap_or(0.0));
    }
    /// Whether a mount can come here: what floats needs water near, and what flies needs room. `yaw` as in `walk`.
    pub fn can_have(&self, mount: &'static Mount, yaw: f32) -> bool {
        let near = &self.near[..self.count];
        !mount.needs_room()
            || self.is_at_helm(mount)
            || match (self.walker, &self.touch) {
                (Some(w), Some(t)) if has_round(t, near, mount, w.feet()) => {
                    // On the board they are where that is.
                    let on_foot = (w.feet(), w.velocity());
                    let who = (self.rider).map_or(on_foot, |r| (r.feet(), r.velocity()));
                    Rider::called(mount, t, near, who, yaw).is_some()
                }
                // Nobody knows yet. In the air there mostly is room.
                _ => mount.flies.is_some(),
            }
    }
    /// What was called can't come here any more.
    pub fn strands(&self) -> bool {
        self.strands
    }
    /// Somebody wants to get off: how that stands since the last step, and what they rode before it.
    pub fn leaves(&self) -> Option<(Leaves, &'static Mount)> {
        self.leaves
    }
    /// Somebody is in a boat.
    pub fn is_afloat(&self) -> bool {
        self.mounted().is_some_and(|m| m.water == OnWater::Floats)
    }
    /// What somebody rides, if they do.
    pub fn mounted(&self) -> Option<&'static Mount> {
        self.rider.map(|r| r.mount())
    }
    pub fn is_on_horse(&self) -> bool {
        self.mounted().is_some_and(|m| m.has_body)
    }
    /// How somebody stands on it, if they do.
    pub fn riding(&self) -> Option<Riding> {
        // Who comes to a place on the board is on it while the ground is still on its way. Else they would be seen on
        // foot in the air for a moment.
        let waits = self.walker.is_some() && !self.ready;
        let board = |m: &&Mount| waits && !m.has_body && !m.needs_room();
        let comes = || self.mount.filter(board).map(|_| Riding::still(self.looks));
        self.rider.map(|r| r.riding()).or_else(comes)
    }

    /// Nothing solid matters: noclip is on, and is meant to be.
    pub fn idle(&self) -> bool {
        self.wish == Way::Noclip
    }
    /// The player waits for shapes: noclip hasn't gone off yet, or something holds them that
    /// they can only leave by flying on.
    pub fn waits(&self) -> bool {
        self.waits || self.rider.is_none() && self.walker.is_some_and(|w| w.is_lost())
    }
    /// Shapes that they need have been missing for a while, and they read so. Whoever falls off the same edge again and
    /// again lacks nothing.
    pub fn lacks(&self) -> bool {
        self.reads[0].1
    }
    /// They have hung in the air for a while, since there is no ground here at all.
    pub fn hangs(&self) -> bool {
        self.reads[1].1
    }

    /// The winds of a kind of zone, which stay from then on. Only once `idle` was false.
    pub fn put_winds(&mut self, zone: u32, winds: Winds) {
        self.own.retain(|o| o.zone != zone);
        let (mounts, blows) = (winds.mounts().to_vec(), winds.blows());
        self.own.push(Own { zone, mounts, blows });
        if let Some(touch) = &mut self.touch {
            touch.put_winds(zone, winds);
        }
    }

    /// The mounts of a kind of zone's own, known once its winds have come.
    pub fn own_mounts(&self, zone: u32) -> &[AtHome] {
        let own = self.own.iter().find(|o| o.zone == zone);
        own.map_or(&[], |o| &o.mounts)
    }
    /// The way that its wind goes in sails, if it has its own.
    pub fn wind_of(&self, zone: u32) -> Option<[f32; 2]> {
        self.own.iter().find(|o| o.zone == zone)?.blows
    }

    /// The same for things that can be pushed over.
    pub fn put_loose(&mut self, zone: u32, loose: Loose) {
        if let Some(touch) = &mut self.touch {
            touch.put_loose(zone, loose);
            self.tumble.get_or_insert_default();
        }
    }
    /// Metres that crates and barrels are from home, all together.
    pub fn pushed(&self) -> f32 {
        self.touch.as_ref().map_or(0.0, |t| t.pushed())
    }
    pub fn pushes(&self) -> Option<[f32; 2]> {
        self.pushes
    }
    /// Another server decides from now on: call it once, before the first `follow` with that one's yards. What it has
    /// somewhere else stays where it is until nobody sees it go.
    pub fn new_server(&mut self) {
        if let Some(tumble) = &mut self.tumble {
            tumble.new_server();
        }
    }
    /// Puts all things where the server has them, but for what oneself pushes, and compares that. Call it before
    /// `tumble`; `time` is the server's clock, `now` one's own, both in milliseconds. `None`: there is no server.
    /// `saw`: from where the last picture was taken.
    pub fn follow(
        &mut self,
        told: Option<(f64, &[net::Yard])>,
        kind_at: &dyn Fn([i32; 2]) -> Option<u32>,
        eyes: WorldPos,
        now: f64,
        dt: f32,
        saw: Option<Sight>,
    ) {
        let (Some(tumble), Some(touch)) = (&mut self.tumble, &mut self.touch) else {
            return;
        };
        let Some((time, yards)) = told else {
            return tumble.alone();
        };
        let (near, own) = (&self.near[..self.count], self.cell.unwrap_or(eyes.cell));
        let view = saw.map(|s| (s, s.cone()));
        for (i, yard) in yards.iter().enumerate() {
            let Some(cell) = yard.cell() else { continue };
            let Some(zone) = kind_at(cell).filter(|z| touch.loose(*z).is_some()) else {
                continue;
            };
            // All cells of a kind show the same, so the nearest counts, as at the server.
            let far = |c| WorldPos::new(c, Vec3::ZERO).from(eyes).with_y(0.0).length();
            let others = yards.iter().enumerate().filter(|o| o.0 != i);
            let mut others = others
                .filter_map(|o| o.1.cell())
                .filter(|c| kind_at(*c) == Some(zone));
            if others.any(|c| far(c) < far(cell)) {
                continue;
            }
            let lies = |l: net::Lies| Lie {
                on: l.on.map(u16::from),
                at: l.at.into(),
                turn: Quat::from_array(l.turn),
            };
            let told = yard.seen(time).map(|s| Told {
                thing: s.number,
                late: Some(lies(s.late)),
                last: Some(lies(s.last)),
                moves: s.moves,
            });
            let is_seen = |at: Vec3, radius: f32| {
                view.is_some_and(|(sight, cone)| {
                    let mut all = near.iter().filter(|n| n.zone == zone);
                    all.any(|n| {
                        let at = WorldPos::new(own, n.at + at).from(sight.eye);
                        let far = at.length();
                        // With its shadow, and as far as one may turn until the next picture.
                        far < SEEN_TO && cone.sees(at, radius + SHADOW + far * TURNS)
                    })
                })
            };
            tumble.follow(touch, zone, told, yard.yours(), now, dt, &is_seen);
        }
    }

    /// Lets things tumble on for `dt` seconds, after everybody has moved. `eyes` is where the camera is. `show` gets
    /// each one that has moved: its kind of zone, its copies in that file, its place and its turn.
    pub fn tumble(&mut self, eyes: WorldPos, dt: f32, show: &mut Show) {
        let (Some(tumble), Some(touch)) = (&mut self.tumble, &mut self.touch) else {
            return;
        };
        let cell = self.cell.unwrap_or(eyes.cell);
        self.pushes = None;
        let on = |on: Option<On>| on.filter(|on| !on.is_ship()).map(|on| on.number() as u16);
        let who = match (&self.rider, &self.walker) {
            (Some(r), _) => Pusher {
                on: on(r.rides_on()),
                ..Pusher::of(r.feet(), r.velocity(), true)
            },
            (None, Some(w)) => Pusher {
                on: on(w.rides_on()),
                ..Pusher::of(w.feet(), self.goes * WALKS, false)
            },
            _ => Pusher::looks_on(eyes.from(WorldPos::new(cell, Vec3::ZERO))),
        };
        tumble.step(touch, &self.near[..self.count], &[who], self.water, dt);
        if who.force > 0.0 && tumble.counts()[0] > 0 {
            self.pushes = Some([who.going.x, who.going.z]);
        }
        for s in tumble.shown() {
            if let Some(l) = touch.loose(s.zone) {
                show(s.zone, l.drawn(s.thing), s.at, s.turn);
            }
        }
    }

    /// The air carries somebody through rock.
    pub fn is_dark(&self) -> bool {
        let at = match (&self.rider, &self.walker) {
            (Some(r), _) => r.is_carried().then(|| r.eyes()),
            (None, Some(w)) => w.is_carried().then(|| w.eyes()),
            _ => None,
        };
        let near = &self.near[..self.count];
        at.zip(self.touch.as_ref())
            .is_some_and(|(at, t)| t.is_dark(near, at))
    }

    /// How steep one walks in a kind of zone, in degrees, in the same way.
    pub fn put_steepest(&mut self, zone: u32, degrees: f32) {
        if let Some(touch) = &mut self.touch {
            touch.put_steepest(zone, degrees);
        }
    }

    /// The water of a kind of zone, in the same way.
    pub fn put_water(&mut self, zone: u32, water: Water) {
        if let Some(touch) = &mut self.touch {
            touch.put_water(zone, water);
        }
    }

    /// What carries people in a kind of zone, which stays from then on. Only once `idle` was false.
    pub fn put_carries(&mut self, zone: u32, carries: Carries) {
        if let Some(touch) = &mut self.touch {
            touch.put_carries(zone, carries);
        }
    }
    /// The world's time in this frame, by which movers go. Call it before moving.
    pub fn set_time(&mut self, seconds: f64) {
        (self.moved, self.clock) = ([0.0; 2], seconds);
        if let Some(touch) = &mut self.touch {
            touch.set_time(seconds);
        }
    }
    /// Radians to the left by which something that carries them turned in this frame, and metres that it rose.
    pub fn moved_by_it(&self) -> [f32; 2] {
        self.moved
    }
    /// What carries them now, the middle of its zone, and where it is in that at the time last set.
    pub fn deck(&self) -> Option<(On, WorldPos, Pose)> {
        let on = match &self.rider {
            Some(r) => r.rides_on(),
            None => self.walker.as_ref()?.rides_on(),
        }?;
        if on.is_ship() {
            let pose = self.touch.as_ref()?.ship(on.number() as u16)?;
            return Some((on, WorldPos::new(self.cell?, Vec3::ZERO), pose));
        }
        let (kind, middle) = on.zone();
        let pose = self.touch.as_ref()?.deck(kind, on.number())?;
        Some((on, WorldPos::new(self.cell?, middle), pose))
    }
    /// Where a deck of a kind of zone is, at the same time. Makes nothing, so it may be asked for many people.
    pub fn deck_of(&self, kind: u32, number: u16) -> Option<Pose> {
        self.touch.as_ref()?.deck(kind, number as usize)
    }

    pub fn stats(&self) -> Stats {
        self.touch
            .as_ref()
            .map_or_else(Stats::default, |t| t.stats())
    }
    /// Steps and frames held for want of ground, and falls ended by putting it back.
    pub fn counts(&self) -> [u32; 2] {
        let walks = self.walker.map(|w| w.counts).unwrap_or_default();
        let rides = self.rider.map(|r| r.counts).unwrap_or_default();
        [
            self.held + walks.held + rides.held,
            self.rescued + walks.rescued + rides.rescued,
        ]
    }
    /// How somebody on foot is on their way up a ledge.
    pub fn climbing(&self) -> Option<Climbing> {
        match &self.rider {
            Some(_) => None,
            None => self.walker.and_then(|w| w.climbing()),
        }
    }
    pub fn glides(&self) -> bool {
        self.rider.is_none() && self.walker.is_some_and(|w| w.glides())
    }
    /// On top of the water, or under it, true.
    pub fn swims(&self) -> Option<bool> {
        let on_foot = self.walker.filter(|_| self.rider.is_none());
        on_foot?.swims()
    }
    /// They are under water, on foot or on what swims there.
    pub fn dives(&self) -> bool {
        self.swims() == Some(true) || self.mounted().is_some_and(|m| m.water == OnWater::Under)
    }
    /// Where the water round a place ends below, and its top. The place counts from `middle`.
    pub fn water_round(&self, at: Vec3) -> Option<[f32; 2]> {
        let near = &self.near[..self.count];
        self.touch.as_ref()?.water_round(near, at)
    }
    /// Metres from a place up to the still water over it. The place counts from `middle`.
    pub fn under_water(&self, at: Vec3) -> Option<f32> {
        let near = &self.near[..self.count];
        self.touch.as_ref()?.under_water(near, at)
    }
    /// In the air by a second jump.
    pub fn jumped_again(&self) -> bool {
        self.rider.is_none() && self.walker.is_some_and(|w| w.jumped_again())
    }
    pub fn stands(&self) -> bool {
        match &self.rider {
            Some(r) => r.rides(),
            None => self.walker.is_some_and(|w| w.stands_on().is_some()),
        }
    }

    /// On foot or on a ride, they stand at the end of the world and want to go on.
    pub fn at_end(&self) -> bool {
        self.ended
    }

    /// What is known of the zone the camera is in.
    pub fn known(&self) -> Known {
        if self.count == 0 {
            // It hasn't looked round here yet.
            return Known::Loading;
        }
        let own = self.near[..self.count].iter().find(|n| n.at == Vec3::ZERO);
        let has = |n: &Near| self.touch.as_ref()?.has_shapes(n.zone);
        match own.map(has) {
            Some(None) => Known::Loading,
            Some(Some(true)) => Known::Here,
            Some(Some(false)) | None => Known::Nothing,
        }
    }

    fn look_round(&mut self, places: &[Place], at: WorldPos) {
        if self.cell == Some(at.cell) && self.count > 0 {
            return;
        }
        if let Some(old) = self.cell {
            let by = [at.cell[0] - old[0], at.cell[1] - old[1]].map(|c| c as f32 * GROUND_CELL);
            let by = Vec3::new(by[0], 0.0, by[1]);
            if let Some(w) = &mut self.walker {
                w.shift(by);
            }
            for r in [&mut self.rider, &mut self.ship].into_iter().flatten() {
                r.shift(by);
            }
            let rider = self.rider.as_ref().filter(|_| self.search.is_some());
            self.search = rider.map(GetsOff::of);
            if let Some(touch) = &mut self.touch {
                touch.shift_ships(by);
            }
        }
        self.cell = Some(at.cell);
        self.count = 0;
        for p in places {
            let d = [p.cell[0] - at.cell[0], p.cell[1] - at.cell[1]];
            if d[0].abs() <= 1 && d[1].abs() <= 1 && self.count < CELLS {
                let at = Vec3::new(d[0] as f32, 0.0, d[1] as f32) * GROUND_CELL;
                self.near[self.count] = Near { zone: p.kind, at };
                self.count += 1;
            }
        }
        // Its own zone first, since that is asked for first.
        self.near[..self.count]
            .sort_unstable_by(|a, b| a.at.length_squared().total_cmp(&b.at.length_squared()));
    }

    /// Call it every frame, before moving, with noclip off or on foot. Asks for what is
    /// missing through `send`, and says whether somebody waits for it; `calm` says that the picture is complete. `dt` is
    /// in seconds.
    pub fn load(
        &mut self,
        places: &[Place],
        at: WorldPos,
        velocity: Vec3,
        calm: bool,
        dt: f32,
        send: &mut dyn FnMut(Ask, bool),
    ) {
        if self.idle() {
            return;
        }
        if self.left_at.is_none_or(|l| l != at) {
            (self.ready, self.free, self.ahead) = (false, true, None);
            if self.wish == Way::Solid {
                self.way = Way::Noclip;
            }
        }
        let holds = std::mem::take(&mut self.holds) || self.way != self.wish;
        self.waited = (self.waited + if holds { dt } else { -dt }).clamp(0.0, 2.0 * SHORT);
        self.waits = self.waited > if self.waits { 0.0 } else { SHORT };
        let hangs = self.rider.is_none() && self.walker.is_some_and(|w| w.has_no_ground());
        for ((secs, says), is) in self.reads.iter_mut().zip([!hangs, hangs]) {
            *secs = (*secs + if holds && is { dt } else { -dt }).clamp(0.0, LONG + SHORT);
            *says = *secs > if *says { LONG - SHORT } else { LONG };
        }
        self.look_round(places, at);
        let Some(touch) = &mut self.touch else { return };
        touch.at_most(usize::MAX);
        self.since += dt;
        if self.since > AGAIN {
            self.since = 0.0;
            touch.try_again();
        }
        let near = &self.near[..self.count];
        let mut asks = [Ask::Tables { zone: 0 }; WAITED_FOR as usize];
        // What somebody waits for comes first, and not one after the other.
        let (here, wide, down) = match (&self.walker, self.ahead) {
            (Some(w), _) => w.needs(),
            (None, Some((ahead, wide))) => (ahead, wide, 0.0),
            (None, None) => (at.pos, 1.0, 0.0),
        };
        // On the board, all of the way that it needs to stop on.
        let rides = self.rider.map(|r| r.needs());
        let short = match rides {
            Some([from, way, wide]) => !touch.has(near, from, way, wide),
            None => !touch.ready(near, here, wide, down),
        };
        let falls = self.walker.is_some_and(|w| w.stands_on().is_none());
        let most = if short {
            WAITED_FOR
        } else if calm || falls || rides.is_some() {
            CALM
        } else {
            BUSY[self.walker.is_some() as usize]
        };
        let asks = &mut asks[..most.saturating_sub(self.under_way) as usize];
        let mut n = 0;
        if short {
            n = match rides {
                Some(needs) => touch.plan_way(near, needs, asks),
                None => touch.plan_here(near, here, wide, down, asks),
            };
        }
        // Whoever was put back and found no ground may wait for a piece that isn't right below them.
        if let Some(needs) = self.walker.filter(|_| rides.is_none()).and_then(|w| w.looks_for()) {
            n += touch.plan_way(near, needs, &mut asks[n..]);
        }
        // Who falls needs all that is below, long before they are there.
        if falls && rides.is_none() {
            n += touch.plan_here(near, here, wide, DROP, &mut asks[n..]);
        }
        let waits = n > 0;
        if n == 0 {
            // While the picture still loads, only as far as one gets in a few seconds.
            let round = if calm { AROUND } else { NEAR };
            n = touch.plan_round(near, at.pos, velocity, round, asks);
        }
        for a in &asks[..n] {
            self.under_way += 1;
            send(*a, waits);
        }
        let ready = match self.walker {
            Some(_) => touch.ready(near, at.pos, 1.0, 0.0),
            // What never comes mustn't keep noclip on.
            None => touch.ready_or_given_up(near, at.pos, 1.0, 0.0),
        };
        if ready {
            self.way = self.wish;
        }
        if ready && (self.free || !self.ready) {
            // What has just arrived may be all round the camera.
            self.free = touch.inside(near, at.pos);
            let walks = self.walker.as_mut().filter(|_| self.rider.is_none());
            if let Some(w) = walks.filter(|_| !self.ready) {
                w.unstick(touch, near);
                self.free = false;
            }
        }
        self.ready = ready;
    }

    /// With noclip on, every frame: what is under the camera, so that F needn't wait for it. `height` is how far off the
    /// nearest surface is, and `calm` says that the picture is complete.
    pub fn look_below(
        &mut self,
        places: &[Place],
        at: WorldPos,
        velocity: Vec3,
        height: f32,
        calm: bool,
        send: &mut dyn FnMut(Ask, bool),
    ) {
        let is_fast = velocity.length() > SLOW[calm as usize];
        if !self.idle() || height > LOW || is_fast || self.under_way >= QUIET {
            return;
        }
        self.look_round(places, at);
        let near = &self.near[..self.count];
        let touch = self.touch.get_or_insert_with(|| Box::new(Touch::new()));
        touch.at_most(KEPT);
        if !touch.has_room() {
            return;
        }
        let mut asks = [Ask::Tables { zone: 0 }; QUIET as usize];
        let asks = &mut asks[..(QUIET - self.under_way) as usize];
        let mut n = touch.plan_tables(near, at.pos, asks);
        n += touch.plan_here(near, at.pos, UNDER, DROP, &mut asks[n..]);
        for a in &asks[..n] {
            self.under_way += 1;
            send(*a, false);
        }
    }

    /// An answer of `len` bytes, or none if there is nothing. `fill` writes them where they
    /// belong.
    pub fn arrived(&mut self, ticket: u32, len: Option<usize>, fill: impl FnOnce(&mut [u8])) {
        self.under_way = self.under_way.saturating_sub(1);
        let Some(touch) = &mut self.touch else { return };
        match ask_of(ticket) {
            Ask::Tables { zone } => match len {
                Some(len) => touch.fill_tables(zone, len, fill),
                None => touch.no_tables(zone),
            },
            Ask::Page { zone, page } => {
                let whole = len == Some(4 * SLOT);
                let fill = |to: &mut [u32]| fill(bytemuck::cast_slice_mut(to));
                touch.fill_page(zone, page, whole.then_some(fill));
            }
        }
    }

    /// The loader started again: nothing that was asked for will come.
    pub fn forget(&mut self) {
        self.under_way = 0;
        if let Some(t) = &mut self.touch {
            t.forget_asked();
        }
    }

    /// How far the flying camera gets of the way it wants to go.
    pub fn fly(&mut self, at: WorldPos, way: Vec3) -> Vec3 {
        let mut by = way;
        self.ahead = None;
        if let (Way::Solid, false, Some(touch)) = (self.way, self.free, &self.touch) {
            let near = &self.near[..self.count];
            // At full speed it can be faster than the loader, and would fly through what isn't
            // there yet. With noclip on, nothing holds it.
            let (ahead, wide) = (at.pos + way * 0.5, 1.0 + way.length() * 0.5);
            if touch.ready_or_given_up(near, ahead, wide, 0.0) {
                by = touch.slide(near, &BALL, at.pos, way).to - at.pos;
            } else {
                (self.ahead, self.holds) = (Some((ahead, wide)), true);
                self.held += 1;
                by = Vec3::ZERO;
            }
        }
        self.left_at = Some(at.moved(by));
        by
    }

    /// Goes on foot or on the board for `dt` seconds; returns where the eyes are. `yaw` is where they look,
    /// for stepping on, and `water` the height of the water below, if there is any.
    pub fn walk(
        &mut self,
        at: WorldPos,
        wish: Wish,
        yaw: f32,
        water: Option<f32>,
        dt: f32,
        now_ms: impl Fn() -> f64,
    ) -> WorldPos {
        let takes_helm = self.mount.is_some_and(|m| self.is_at_helm(m));
        let (Some(w), Some(touch)) = (&mut self.walker, &mut self.touch) else {
            return at;
        };
        (self.goes, self.water, self.looks) = (wish.way, water, yaw);
        self.took = false;
        let falls = self.rider.is_none() && w.stands_on().is_none();
        if let Some(t) = self.dry_for.as_mut().filter(|t| falls && **t < NO_LONGER) {
            *t += dt;
            (self.holds, self.left_at) = (true, Some(at));
            return at;
        }
        let near = &self.near[..self.count];
        // From one mount to another it gets off first.
        let begun = self.search.take();
        let leaves = (self.rider).filter(|r| begun.is_some() || self.mount != Some(r.mount()));
        let mut place = None;
        self.leaves = leaves.map(|r| {
            let rode = |s: &GetsOff| s.from().distance(r.feet()) > RIDES_OFF;
            if begun.as_ref().is_some_and(rode) && wish.way != Vec3::ZERO {
                return (Leaves::RodeOn, r.mount());
            }
            // Where they only roll on or slide, it begins again.
            let begun = begun.filter(|s| !rode(s));
            let mut search = begun.unwrap_or_else(|| GetsOff::of(&r));
            let until = now_ms() + LOOKS_MS;
            let how = loop {
                match search.go(touch, near) {
                    Poll::Ready(found) => {
                        place = found;
                        break found.map_or(Leaves::NoRoom, |_| Leaves::Off);
                    }
                    Poll::Pending if now_ms() >= until => {
                        self.search = Some(search);
                        break Leaves::Looks;
                    }
                    Poll::Pending => {}
                }
            };
            (how, r.mount())
        });
        match self.leaves {
            // Off the one that they ride, and not onto it again at once.
            Some((Leaves::Off, on)) => self.mount = self.mount.filter(|&m| m != on),
            Some((_, on)) => self.mount = Some(on),
            None => {}
        }
        if let (Some(r), Some((eyes, velocity))) = (leaves, place) {
            let counts = w.counts;
            let walker = Walker::new(eyes, velocity).with_home(r.home());
            *w = if r.mount().needs_room() && !r.mount().has_deck() {
                walker
            } else {
                walker.with_ride(r.ride())
            };
            w.counts = counts;
            w.counts.held += r.counts.held;
            w.counts.rescued += r.counts.rescued;
            self.rider = None;
            if r.mount().has_deck() {
                self.ship = Some(r);
                touch.put_ship(OWN_SHIP, self.clock - f64::from(dt), deck_of(&r));
            }
        }
        let comes = self.mount.filter(|_| self.rider.is_none() && self.ready);
        if comes.is_some() && takes_helm {
            self.rider = self.ship.take().map(|s| s.with_home(w.home()));
        } else if let Some(mount) = comes.filter(|m| m.needs_room()) {
            // It waits for the shapes round it.
            if has_round(touch, near, mount, w.feet()) {
                let rider = Rider::called(mount, touch, near, (w.feet(), w.velocity()), yaw);
                self.strands = rider.is_none();
                self.rider = rider.map(|r| r.with_home(w.home()));
                // There is only one of them.
                self.ship = self.ship.filter(|_| self.strands);
            }
        } else if comes.is_some() && touch.under_water(near, w.feet()).is_some_and(|d| d > DEEP[1]) {
            // What goes over land and water has no place under it.
            self.strands = true;
        } else if let Some(mount) = comes {
            let mut feet = w.feet();
            let middle = WorldPos::new(self.cell.unwrap_or(at.cell), Vec3::ZERO);
            let there = (self.waiting.take().filter(|_| mount.has_body))
                .map(|(at, looks)| (at.from(middle), looks))
                .filter(|(at, _)| {
                    // Not through a wall, nor where rock is beside its saddle, nor after they have gone away from it:
                    // then it comes to them.
                    let (head, way) = (feet + Vec3::Y * (TALL - HEAD), *at - feet);
                    let body = *at + Vec3::Y * (mount.hovers + TALL * 0.5);
                    way.length() < REACH + EYES
                        && touch.sweep(near, &Body::ball(HEAD), head, way).is_none()
                        && touch.out_of(near, &Body::capsule(HEAD, TALL), body) == Vec3::ZERO
                        && !touch.inside(near, body)
                });
            if let Some((at, _)) = there {
                feet = at;
                self.took = true;
            }
            if mount.has_body {
                // Up into the saddle at once, or he would grow out of the ground. As far as there is room.
                let head = Body::ball(HEAD);
                let way = Vec3::Y * mount.hovers;
                let hit = touch.sweep(near, &head, feet + Vec3::Y * (TALL - HEAD), way);
                feet += way * hit.map_or(1.0, |h| (h.part - 0.05).max(0.0));
                self.ship = None;
            }
            let (velocity, yaw) = match there {
                Some((_, looks)) => (Vec3::ZERO, looks),
                None => (w.velocity(), yaw),
            };
            let rider = Rider::on(mount, feet, velocity, yaw);
            self.rider = Some(rider.with_home(w.home()).with_ride(w.ride()));
        }
        // What flies belongs to its zone, and goes to no other.
        let end = Vec3::splat(GROUND_CELL * 0.5 - WIDE);
        if let Some(s) = &mut self.ship {
            s.go(touch, near, ADRIFT, None, dt);
            s.keep_in(-end, end);
            touch.put_ship(OWN_SHIP, self.clock, deck_of(s));
        } else {
            touch.keep_ships(|n| n != OWN_SHIP);
        }
        let through = self.rider.and_then(|r| r.lets_through(touch, near, &wish));
        self.sinks = if through.is_some() { self.sinks + dt } else { 0.0 };
        if let (Some(r), Some((eyes, velocity)), true) = (self.rider, through, self.sinks > THROUGH) {
            let counts = w.counts;
            *w = Walker::new(eyes, velocity).with_home(r.home()).glides_alone();
            w.counts = counts;
            // H is let go of for them: `strands` until the page has seen it.
            (self.rider, self.strands, self.sinks) = (None, true, 0.0);
        }
        // A wind can carry somebody up into a sea from below. One that takes them on through it keeps them.
        let deep = (self.rider).filter(|r| !r.mount().needs_room() && !r.is_carried()).is_some_and(|r| {
            touch.under_water(near, r.feet()).is_some_and(|d| d > DEEP[1])
        });
        self.dips = if deep { self.dips + dt } else { 0.0 };
        let beached = self.rider.is_some_and(|r| r.is_beached(touch, near, &wish));
        self.beaches = if beached { self.beaches + dt } else { 0.0 };
        self.strands |= self.dips > DIPS || self.beaches > BEACHES;
        self.ended = false;
        let (eyes, holds) = if let Some(r) = &mut self.rider {
            let held = r.counts.held;
            r.go(touch, near, wish, water, dt);
            let [low, high] = if r.mount().flies.is_some() {
                [-end, end]
            } else {
                ends(touch, near)
            };
            r.keep_in(low, high);
            self.ended = r.mount().flies.is_none() && wants_out(r.eyes(), wish.way, [low, high]);
            self.moved = r.moved_by_it();
            (r.eyes(), r.counts.held > held)
        } else {
            let held = w.counts.held;
            w.go(touch, near, wish, dt);
            let [low, high] = ends(touch, near);
            w.keep_in(low, high);
            self.ended = wants_out(w.eyes(), wish.way, [low, high]);
            self.moved = w.moved_by_it();
            (w.eyes(), w.counts.held > held)
        };
        self.holds = holds;
        let to = WorldPos::new(self.cell.unwrap_or(at.cell), eyes);
        self.left_at = Some(to);
        to
    }

    /// Metres that the eyes are over the ground, or over where it would be while they are in the air.
    pub fn over(&self) -> f32 {
        EYES + self
            .mounted()
            .map_or(0.0, |m| if m.has_body { m.hovers } else { 0.0 })
    }
    /// Whose middle `sweep` counts from.
    pub fn middle(&self) -> WorldPos {
        WorldPos::new(self.cell.unwrap_or_default(), Vec3::ZERO)
    }
    /// What a ball meets first on its way, of what is here.
    pub fn sweep(&self, radius: f32, from: Vec3, way: Vec3) -> Option<Hit> {
        let near = &self.near[..self.count];
        self.touch
            .as_ref()?
            .sweep(near, &Body::ball(radius), from, way)
    }

    /// The same for the camera behind them.
    pub fn looks(&self, radius: f32, from: Vec3, way: Vec3) -> Option<Hit> {
        let near = &self.near[..self.count];
        self.touch
            .as_ref()?
            .looks(near, &Body::ball(radius), from, way)
    }

    /// Metres a second, on foot.
    pub fn velocity(&self) -> Vec3 {
        match &self.rider {
            Some(r) => r.velocity(),
            None => self.walker.map_or(Vec3::ZERO, |w| w.velocity()),
        }
    }
}

#[cfg(test)]
#[path = "feet_drop_test.rs"]
mod drops;
#[cfg(test)]
#[path = "feet_test.rs"]
mod tests;
