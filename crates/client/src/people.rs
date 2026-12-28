//! Oneself and others, between how the engine knows them and how the server is told: see `crates/net`.

use glam::{Quat, Vec3};
use hero::Ride;
use net::{
    Answer, Company, Deck, Fleet, Id, Left, MOST_PEOPLE, Mine, Name, Names, News, Person, SHIP,
    SHIPS, Shared, Stance, State, Things, Welcome, Yard, ship_of,
};
use touch::mover::Pose;

use crate::camera::WorldPos;
use crate::feet::OWN_SHIP;
use crate::others::Other;
use crate::params::Choice;
use crate::steeds::Steed;
use crate::who::Who;

/// Metres a second at which `Ride::speed` is 1.
const FASTEST: f32 = 40.0;
/// Slower than this, in metres a second, the body looks where it did.
const TURNS: f32 = 0.5;
/// `State::rides` for the board. The others are `Mount::number`.
const BOARD: u8 = 1;
/// Metres between where somebody says they are and where this page has their deck. If it is more, the deck with that
/// number is another one here: the other page has other zone files.
const ANOTHER: f32 = 60.0;

/// Added to somebody's `Other::id`, it is that of the ship that they have left.
const LEFT: u32 = 1 << 16;
/// A ship that was here in the last picture so many metres off, under another number, needn't fade in.
const SAME: f32 = 3.0;
/// Milliseconds in which a ship fades.
const FADES_MS: f64 = 400.0;

/// Oneself in this frame.
#[derive(Clone, Copy, Debug)]
pub struct Me {
    /// Only looks on, from a camera at `at`. Nobody sees them.
    pub watches: bool,
    /// The soles of the feet, also on a board; on a steed, the ground below its hooves.
    pub at: WorldPos,
    /// Without the speed of what carries them.
    pub velocity: Vec3,
    /// Where the eyes look, as `Other::yaw` counts; for whoever climbs, where the wall is.
    pub looks: f32,
    pub on_ground: bool,
    pub stance: Stance,
    /// On a board or a steed: where it looks, how far into a curve, and how deep in the knees.
    pub ride: Option<[f32; 3]>,
    pub steed: Option<&'static Steed>,
    /// What carries them: its number, the middle of its zone, and where it is there in this frame.
    pub deck: Option<(u16, WorldPos, Pose)>,
    /// Where the ship is that they have left, and where its bow looks.
    pub left: Option<(WorldPos, f32)>,
    /// Radians by which that turned them since the last frame.
    pub turned: f32,
    /// `Mine::goes`.
    pub goes: Option<[f32; 2]>,
    pub choice: Choice,
}

/// The server that this page was built for, if there is one: `build.rs`. `web/live.js` gets all of it, and
/// `tools/pages/publish.sh` finds it by its first word in the finished engine.
pub const SERVER: &str = concat!("people-server=", env!("PEOPLE_SERVER"), " ");
const HAS_SERVER: bool = !env!("PEOPLE_SERVER").is_empty();

/// Whether a page at this address may look for others at all: only on this computer, or if it was built for a server.
pub fn may_ask(host: &str) -> bool {
    HAS_SERVER || matches!(host, "localhost" | "127.0.0.1")
}

/// What has come from the server.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Said {
    Right,
    /// It speaks another version than this page, so there is nothing more to say.
    OtherVersion,
}

/// Everybody else, and what they are told of oneself. It knows neither the connection nor a clock.
#[derive(Default)]
pub struct People {
    company: Company,
    shared: Shared,
    /// The server's time was known in the last frame, so all decks are where everybody has them.
    is_on_time: bool,
    /// Milliseconds since 1970 at which this page's own clock, by which all is told here, was 0. An `Ask` counts
    /// from 1970.
    pub began: f64,
    /// Where one's own body looked last.
    yaw: Option<f32>,
    others: Vec<Other>,
    /// One's own number, by which others know one's ship.
    id: Option<Id>,
    /// Everybody's ships, and as they are in this picture.
    fleet: Fleet,
    ships: Vec<Ship>,
    /// The crates of the cells around, and when anything last came.
    yards: Vec<Yard>,
    came: f64,
    /// `Mine::begun`.
    begun: u8,
    /// What others are called, by their number's place, and since when they wave.
    names: Vec<Option<(Id, Name)>>,
    waving: Vec<(Id, f64)>,
}

/// Somebody's flying ship in this picture.
#[derive(Clone, Copy, Debug)]
struct Ship {
    id: Id,
    steed: &'static Steed,
    at: WorldPos,
    ride: Ride,
    /// Nobody is at its helm.
    empty: bool,
    shows: f32,
}
impl Ship {
    /// Its deck in the metres of a cell.
    fn deck(&self, cell: [i32; 2]) -> Pose {
        let at = self.at.from(WorldPos::new(cell, Vec3::ZERO));
        self.steed.deck(at, &self.ride)
    }
}

/// Without a word for so many milliseconds the server is gone, and one's own page decides about crates again.
const SILENCE_MS: f64 = 5000.0;

impl People {
    /// What came is no longer known in full: from here on only what comes next counts. The server hears of it, and
    /// tells again what it tells only once.
    pub fn begin(&mut self) {
        self.company.clear();
        self.yards.clear();
        self.names.clear();
        self.begun = self.begun.wrapping_add(1);
    }

    /// A message, and when it came. `cell`: the one that one is in oneself. What can't be read is left out.
    pub fn hear(&mut self, said: &[u8], when: f64, cell: [i32; 2]) -> Said {
        if let Some(news) = News::read(said) {
            self.shared.hear(news.time.into(), when);
            self.company.hear(&news, when, cell);
            self.came = when;
        } else if let Some(things) = Things::read(said) {
            self.came = when;
            self.hear_things(&things, when, cell);
        } else if let Some(names) = Names::read(said) {
            self.names.resize(MOST_PEOPLE, None);
            for (id, name) in names.list() {
                if let Some(of) = self.names.get_mut(id.number()) {
                    *of = Some((id, name));
                }
            }
        } else if let Some(Answer { time, sent }) = Answer::read(said) {
            self.shared.answer(time.into(), sent - self.began, when);
        } else if let Some(welcome) = Welcome::read(said) {
            // The first word of each connection. Whoever was known has another number there.
            self.begin();
            self.id = Some(welcome.id);
            (self.shared, self.is_on_time) = (Shared::default(), false);
            if !welcome.fits() {
                return Said::OtherVersion;
            }
        }
        Said::Right
    }

    /// `cell` as in `hear`. A cell that is told of for the first time comes whole.
    fn hear_things(&mut self, things: &Things, when: f64, cell: [i32; 2]) {
        let far = |c: [i32; 2]| (c[0] - cell[0]).abs().max((c[1] - cell[1]).abs());
        self.yards.retain(|y| y.cell().is_some_and(|c| far(c) <= 2));
        // Until its clock is known, a page can't say what is late.
        let now = self.shared.at(when).unwrap_or(things.time.into());
        let known = self
            .yards
            .iter_mut()
            .find(|y| y.cell() == Some(things.cell));
        match known {
            // What was told while one was away isn't known, so it begins anew.
            Some(y) => y.hear(things, now, when),
            None if things.is_all => {
                let mut y = Yard::default();
                y.hear(things, now, when);
                self.yards.push(y);
            }
            None => {}
        }
    }

    /// The crates of the cells around that a server decides about, and its clock in milliseconds.
    pub fn yards(&self, now: f64) -> Option<(f64, &[Yard])> {
        let is_there = !self.yards.is_empty() && now - self.came < SILENCE_MS;
        self.shared
            .at(now)
            .filter(|_| is_there)
            .map(|t| (t, &self.yards[..]))
    }

    /// The server's clock in seconds, once it is known: the same for everybody.
    pub fn time(&self, now: f64) -> Option<f64> {
        self.shared.at(now).map(|ms| ms / 1000.0)
    }

    /// What the server is told in this frame, into the front of `b`. Returns how many bytes that is. Until the clock is
    /// right one isn't seen: whoever is on a ship jumps with it then, and a second place at once isn't believed.
    pub fn say(&mut self, me: &Me, now: f64, b: &mut [u8; Mine::MOST_BYTES]) -> usize {
        let is_on_time = std::mem::replace(&mut self.is_on_time, self.shared.at(now).is_some());
        Mine {
            watches: me.watches || !is_on_time,
            heard: self.company.heard(),
            time: now as u64 as u32,
            state: state(me, &mut self.yaw, self.id),
            goes: me.goes,
            begun: self.begun,
        }
        .write(b)
    }

    /// Where everybody else is in this frame. `decks`: where this page has the deck with that number of the zone in
    /// a cell, if it knows it.
    pub fn others(&mut self, now: f64, decks: Decks) -> &[Other] {
        self.others.clear();
        let people = self.company.people(now);
        for p in people {
            self.fleet.hear(p.id, p.ship, now);
        }
        self.fleet.go(now);
        let was = std::mem::take(&mut self.ships);
        let shown = |s: &net::Ship| shows(s, people, &was, now);
        let told = self.fleet.all().iter().filter_map(|s| ship(s, shown(s)));
        self.ships = told.collect();
        let (ships, id) = (&self.ships, self.id);
        // One's own is the one with one's own number, and those of others are here.
        let decks = |cell: [i32; 2], number: u16| match number {
            _ if number < SHIPS => decks(cell, number),
            _ if id.is_some_and(|id| ship_of(id) == number) => decks(cell, OWN_SHIP),
            _ => {
                let ship = ships.iter().find(|s| ship_of(s.id) == number);
                Some(ship?.deck(cell))
            }
        };
        let waving = &mut self.waving;
        waving.retain(|w| people.iter().any(|p| p.id == w.0 && p.waves));
        for p in people.iter().filter(|p| p.waves) {
            if !waving.iter().any(|w| w.0 == p.id) {
                waving.push((p.id, now));
            }
        }
        let names = &self.names;
        self.others.extend(people.iter().map(|p| {
            let name = names.get(p.id.number()).copied().flatten();
            let since = waving.iter().find(|w| w.0 == p.id);
            Other {
                waves: since.map(|w| ((now - w.1) / 1000.0) as f32),
                name: name.filter(|n| n.0 == p.id).map(|n| n.1),
                ..other(p, &decks)
            }
        }));
        let left = ships.iter().filter(|s| s.empty).map(|s| Other {
            id: LEFT | u32::from(s.id.0),
            choice: Choice::Always(Who::SPIRIT),
            at: s.at,
            velocity: Vec3::ZERO,
            yaw: s.ride.yaw,
            on_ground: true,
            stance: Stance::Plain,
            waves: None,
            name: None,
            steed: Some(s.steed),
            ride: Some(s.ride),
            empty: true,
            shows: s.shows,
        });
        self.others.extend(left);
        &self.others
    }
}

/// How much of a ship is seen: it comes with its owner, but doesn't go with them.
fn shows(s: &net::Ship, people: &[Person], was: &[Ship], now: f64) -> f32 {
    let at = WorldPos::new(s.berth.cell, s.berth.feet.into());
    let same = |w: &&Ship| w.id == s.id || w.at.from(at).length() < SAME;
    let before = was.iter().find(same).map_or(0.0, |w| w.shows);
    let owner = people.iter().find(|p| p.id == s.id);
    let left = (net::fleet::LINGERS_MS - (now - s.heard)) / FADES_MS;
    before.max(owner.map_or(0.0, |p| p.shows)).min(left as f32)
}

/// As `ride_as_told` for whoever steers one. This page knows no other ship.
fn ship(s: &net::Ship, shows: f32) -> Option<Ship> {
    let steed = Steed::told(SHIP)?;
    let b = &s.berth;
    let velocity = Vec3::from(b.velocity);
    let ride = Ride {
        yaw: b.yaw,
        bank: b.bank,
        speed: (velocity.with_y(0.0).length() / steed.mount.fastest).min(1.0),
        low: 0.0,
        face: steed.mount.flies?.face(velocity.y, b.yaw),
    };
    Some(Ship {
        id: s.id,
        steed,
        at: WorldPos::new(b.cell, b.feet.into()),
        ride,
        empty: b.empty,
        shows,
    })
}

/// How somebody rides whose body looks along `yaw`. A ship goes up with its bow first.
fn ride_as_told(s: &State, yaw: f32, steed: Option<&'static Steed>) -> Option<Ride> {
    let velocity = Vec3::from(s.velocity);
    let flies = steed.and_then(|s| s.mount.flies);
    (s.rides == BOARD || steed.is_some()).then(|| Ride {
        yaw,
        bank: s.bank,
        speed: (velocity.with_y(0.0).length() / steed.map_or(FASTEST, |s| s.mount.fastest))
            .min(1.0),
        low: s.low,
        face: flies.map_or(Vec3::Y, |f| f.face(velocity.y, yaw)),
    })
}

/// See `People::others`. The pose is in the metres of its zone.
pub type Decks<'a> = &'a dyn Fn([i32; 2], u16) -> Option<Pose>;

/// Where somebody looks who looked along +Z before it turned them.
fn yaw_of(turn: Quat) -> f32 {
    let z = turn * Vec3::Z;
    z.x.atan2(z.z)
}

/// `yaw`: where the body looked before, and does now. `id`: one's own.
fn state(me: &Me, yaw: &mut Option<f32>, id: Option<Id>) -> State {
    let [vx, _, vz] = me.velocity.to_array();
    let (body, bank, low) = match me.ride {
        Some([yaw, bank, low]) => (yaw, bank, low),
        None if me.stance == Stance::Climbs => (me.looks, 0.0, 0.0),
        None if vx.hypot(vz) > TURNS => (vx.atan2(vz), 0.0, 0.0),
        None => (yaw.map_or(me.looks, |y| y + me.turned), 0.0, 0.0),
    };
    // Whoever flies has no body. It begins as on their own page: looking where the eyes do when they land.
    *yaw = (!me.watches).then_some(body);
    let at = me.at.moved(Vec3::ZERO);
    // The message has one cell for both. Out of its own zone's cell a deck isn't told of.
    let own = me.deck.filter(|(_, middle, _)| middle.cell == at.cell);
    let own = own.and_then(|(number, middle, pose)| match number {
        OWN_SHIP => Some((ship_of(id?), middle, pose)),
        _ => Some((number, middle, pose)),
    });
    let deck = own.map(|(number, middle, pose)| Deck {
        number,
        feet: (pose.turn.inverse() * (at.from(middle) - pose.pos)).to_array(),
        turn: yaw_of(pose.turn),
    });
    State {
        cell: at.cell,
        feet: at.pos.to_array(),
        velocity: me.velocity.to_array(),
        yaw: body,
        bank,
        low,
        on_ground: me.on_ground,
        stance: me.stance,
        rides: match (me.steed, me.ride) {
            (Some(steed), _) => steed.mount.number,
            (None, Some(_)) => BOARD,
            (None, None) => 0,
        },
        deck,
        left: me.left.map(|(at, yaw)| {
            let at = at.moved(Vec3::ZERO);
            Left {
                cell: at.cell,
                feet: at.pos.to_array(),
                yaw,
            }
        }),
        choice: match me.choice {
            // They see with their own eyes, and others see them all the same.
            Choice::Nobody | Choice::Zones => 0,
            // Whoever has no number there looks like the zone's.
            Choice::Always(who) if who.number() < net::heroes::MOST_HEROES => 1 + who.number() as u16,
            Choice::Always(_) => 0,
        },
    }
}

fn other(p: &Person, decks: Decks) -> Other {
    let s = &p.state;
    let mut at = WorldPos::new(s.cell, Vec3::from(s.feet));
    let (mut velocity, mut yaw) = (Vec3::from(s.velocity), s.yaw);
    if let Some(d) = s.deck
        && let Some(pose) = decks(s.cell, d.number)
        && let on_it = pose.pos + pose.turn * Vec3::from(d.feet)
        && on_it.distance(s.feet.into()) < ANOTHER
    {
        // It has gone on since they told of it, and they with it.
        at = WorldPos::new(s.cell, on_it).moved(Vec3::ZERO);
        let turned = yaw_of(pose.turn) - d.turn;
        velocity = Quat::from_rotation_y(turned) * velocity;
        yaw += turned;
    }
    let steed = Steed::told(s.rides);
    Other {
        id: p.id.0.into(),
        // Somebody whom this page doesn't know yet looks like the zone's.
        choice: (s.choice as usize)
            .checked_sub(1)
            .and_then(Who::nth)
            .map_or(Choice::Zones, Choice::Always),
        at,
        velocity,
        yaw,
        on_ground: s.on_ground,
        stance: s.stance,
        waves: None,
        name: None,
        steed,
        // What a newer page rides and this one doesn't know looks like on foot.
        ride: ride_as_told(s, yaw, steed),
        empty: false,
        shows: p.shows,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use gpu::rows::CELL_METRES;
    use net::{Hello, VERSION};
    use server::room::Room;
    use server::wire::{Gone, Wire};
    use std::collections::VecDeque;
    use std::sync::{Arc, Mutex};

    fn me() -> Me {
        Me {
            watches: false,
            at: WorldPos::new([-3, 7], Vec3::new(280.0, 12.5, -100.0)),
            velocity: Vec3::new(5.0, 0.0, 0.0),
            looks: 1.0,
            on_ground: true,
            stance: Stance::Plain,
            ride: None,
            steed: None,
            deck: None,
            left: None,
            turned: 0.0,
            goes: None,
            choice: Choice::Always(Who::ROOK),
        }
    }

    /// Through the few bytes to another page, whose own cell is `near`.
    fn seen(me: &Me, yaw: &mut Option<f32>, near: [i32; 2]) -> Other {
        let packed = state(me, yaw, None).pack(Id(9), 0);
        let (id, _, state) = State::unpack(&packed, near);
        let p = Person {
            id,
            state,
            waves: false,
            shows: 1.0,
            ship: None,
        };
        other(&p, &|_, _| None)
    }

    #[test]
    fn others_see_how_one_moves_and_on_whom() {
        let camel = Steed::told(3).unwrap();
        let seen = |me: &Me| seen(me, &mut None, [-3, 7]);
        for stance in [Stance::Glides, Stance::Swims, Stance::Dives, Stance::Again] {
            assert_eq!(seen(&Me { stance, ..me() }).stance, stance);
        }
        let climbs = seen(&Me {
            stance: Stance::Climbs,
            looks: -1.0,
            ..me()
        });
        assert!(climbs.stance == Stance::Climbs && (climbs.yaw + 1.0).abs() < 0.01);
        let rides = seen(&Me {
            ride: Some([0.5, 0.2, 0.0]),
            steed: Some(camel),
            ..me()
        });
        assert_eq!(rides.steed, Some(camel));
        // As fast as it can go, which is less than half as fast as a board.
        let goes = seen(&Me {
            velocity: Vec3::new(camel.mount.fastest, 0.0, 0.0),
            ride: Some([0.5, 0.2, 0.0]),
            steed: Some(camel),
            ..me()
        });
        assert!(goes.ride.unwrap().speed > 0.98);
        assert!((rides.ride.unwrap().yaw - 0.5).abs() < 0.01);
        // From a page that knows more mounts than this one.
        let new = State {
            rides: 15,
            ..State::default()
        };
        let new = Person {
            id: Id(1),
            state: new,
            waves: false,
            shows: 1.0,
            ship: None,
        };
        let new = other(&new, &|_, _| None);
        assert!(new.ride.is_none() && new.steed.is_none());
    }

    #[test]
    fn others_see_what_one_does() {
        assert_eq!(net::PITCH, CELL_METRES);
        let mut yaw = None;
        let o = seen(&me(), &mut yaw, [-2, 6]);
        assert!(o.at.from(me().at).length() < 0.02, "{:?}", o.at);
        assert_eq!((o.id, o.choice, o.on_ground), (9, me().choice, true));
        assert!((o.yaw - std::f32::consts::FRAC_PI_2).abs() < 0.01 && o.ride.is_none());
        // Standing still they go on looking there, wherever the camera looks.
        let still = Me {
            velocity: Vec3::ZERO,
            looks: 3.0,
            ..me()
        };
        assert!((seen(&still, &mut yaw, [-3, 7]).yaw - o.yaw).abs() < 0.01);
        assert!((seen(&still, &mut None, [-3, 7]).yaw - 3.0).abs() < 0.01);
        // Whoever has flown there looks where their eyes do, not along their flight.
        let flies = Me {
            watches: true,
            ..me()
        };
        state(&flies, &mut yaw, None);
        assert!((seen(&still, &mut yaw, [-3, 7]).yaw - 3.0).abs() < 0.01);

        let rides = Me {
            velocity: Vec3::new(0.0, 0.0, 20.0),
            ride: Some([0.5, -0.6, 0.4]),
            choice: Choice::Nobody,
            ..me()
        };
        let o = seen(&rides, &mut yaw, [-3, 7]);
        let r = o.ride.unwrap();
        assert!((r.yaw - 0.5).abs() < 0.01 && (r.bank + 0.6).abs() < 0.04);
        assert!((r.speed - 0.5).abs() < 0.01 && (r.low - 0.4).abs() < 0.17);
        assert_eq!(o.choice, Choice::Zones);
    }

    #[test]
    fn whoever_is_on_a_deck_is_where_this_page_has_it() {
        let told = State {
            feet: [10.0, 5.0, 0.0],
            velocity: [0.0, 0.0, 2.0],
            deck: Some(Deck {
                number: 7,
                feet: [0.0, 1.0, 94.0],
                turn: 0.0,
            }),
            ..State::default()
        };
        let p = Person {
            id: Id(1),
            state: told,
            waves: false,
            shows: 1.0,
            ship: None,
        };
        // It has turned by a quarter meanwhile.
        let pose = |x: f32| Pose {
            turn: Quat::from_rotation_y(std::f32::consts::FRAC_PI_2),
            pos: Vec3::new(x, 4.0, 0.0),
        };
        let here = |x: f32| other(&p, &|cell, n| (cell == [0, 0] && n == 7).then(|| pose(x)));
        let o = here(-80.0);
        assert!(
            o.at.pos.distance(Vec3::new(14.0, 5.0, 0.0)) < 1e-3,
            "{:?}",
            o.at
        );
        assert!((o.yaw - std::f32::consts::FRAC_PI_2).abs() < 1e-3);
        assert!(o.velocity.distance(Vec3::X * 2.0) < 1e-3);
        // Far away it is another ship, and an unknown one is none.
        assert_eq!(here(-200.0).at.pos, Vec3::new(10.0, 5.0, 0.0));
        assert_eq!(other(&p, &|_, _| None).at.pos, Vec3::new(10.0, 5.0, 0.0));
    }

    /// The page's end of a line to the server's room, in memory.
    #[derive(Clone, Default)]
    struct End(Arc<Mutex<Line>>);
    #[derive(Default)]
    struct Line {
        to_room: VecDeque<Vec<u8>>,
        to_page: VecDeque<Vec<u8>>,
        is_cut: bool,
    }
    impl Wire for End {
        fn hear(&mut self, into: &mut [u8]) -> Result<Option<usize>, Gone> {
            let mut l = self.0.lock().unwrap();
            if l.is_cut {
                return Err(Gone);
            }
            let said = l.to_room.pop_front();
            Ok(said.map(|m| {
                into[..m.len()].copy_from_slice(&m);
                m.len()
            }))
        }
        fn is_free(&mut self) -> Result<bool, Gone> {
            Ok(true)
        }
        fn send(&mut self, write: &mut dyn FnMut(&mut [u8]) -> usize) -> Result<(), Gone> {
            let mut b = vec![0; News::MOST_BYTES];
            let len = write(&mut b);
            b.truncate(len);
            self.0.lock().unwrap().to_page.push_back(b);
            Ok(())
        }
    }

    /// A page: its clock began `began` milliseconds before the server's.
    struct Page {
        people: People,
        end: End,
        began: f64,
    }
    impl Page {
        fn new(room: &mut Room, began: f64) -> Page {
            let mut page = Page {
                people: People::default(),
                end: End::default(),
                began,
            };
            page.join(room, 0);
            page
        }
        fn join(&mut self, room: &mut Room, ms: u32) {
            self.end = End::default();
            let hello = Hello::OURS.write().to_vec();
            let sent = f64::from(ms) + self.began;
            let ask = net::Ask { sent }.write().to_vec();
            self.end.0.lock().unwrap().to_room.extend([hello, ask]);
            room.enter(Box::new(self.end.clone()), ms);
        }
        /// A picture, as `live.rs` does it. `says`: it is time to send, too.
        fn draw(&mut self, ms: u32, me: &Me, says: bool) -> Vec<Other> {
            let now = f64::from(ms) + self.began;
            let mut line = self.end.0.lock().unwrap();
            while let Some(m) = line.to_page.pop_front() {
                assert_eq!(self.people.hear(&m, now, me.at.cell), Said::Right);
            }
            let mut b = [0; Mine::MOST_BYTES];
            let len = self.people.say(me, now, &mut b);
            if says && !line.is_cut {
                line.to_room.push_back(b[..len].to_vec());
            }
            self.people.others(now, &|_, _| None).to_vec()
        }
    }

    /// Two pages and the server for `ms.len()` milliseconds, a picture every 10. `me`: what the first does
    /// then; the second stands and looks. Returns what each sees in each picture.
    fn play(
        room: &mut Room,
        pages: &mut [Page; 2],
        ms: std::ops::Range<u32>,
        me: impl Fn(f32) -> Me,
    ) -> Vec<[Vec<Other>; 2]> {
        let stands = Me {
            at: WorldPos::new([0, 0], Vec3::new(20.0, 1.0, 5.0)),
            velocity: Vec3::ZERO,
            choice: Choice::Zones,
            ..self::me()
        };
        ms.step_by(10)
            .map(|ms| {
                if ms % 50 == 0 {
                    room.go(ms);
                }
                let says = ms % 50 == 20;
                [
                    pages[0].draw(ms, &me(ms as f32 / 1000.0), says),
                    pages[1].draw(ms, &stands, says),
                ]
            })
            .collect()
    }

    /// Straight on along x, over the edge into the next cell.
    fn goes(seconds: f32, speed: f32) -> Me {
        Me {
            at: WorldPos::new([0, 0], Vec3::new(speed * seconds, 1.0, 0.0)),
            velocity: Vec3::X * speed,
            ..me()
        }
    }

    /// In all pictures: one person, on that way, a little late, and each step as long as the last.
    fn runs_smoothly(seen: &[[Vec<Other>; 2]], from: u32, speed: f32) {
        let x = |o: &Other| o.at.from(WorldPos::new([0, 0], Vec3::ZERO)).x;
        for (i, s) in seen.iter().enumerate() {
            let [other] = &s[1][..] else {
                panic!("{} people", s[1].len())
            };
            let now = (from as f32 + i as f32 * 10.0) / 1000.0;
            let late = now - x(other) / speed;
            assert!((0.09..0.36).contains(&late), "{late} s late");
            if let Some(before) = i.checked_sub(1).map(|b| &seen[b][1][0]) {
                let step = x(other) - x(before);
                let due = speed * 0.01;
                assert!((step - due).abs() < 0.25 * due + 0.01, "{step} for {due}");
            }
        }
    }

    #[test]
    fn two_pages_see_each_other_walk_ride_and_change() {
        let mut room = Room::new();
        let mut pages = [Page::new(&mut room, 900.0), Page::new(&mut room, 71_234.5)];
        let walk = |s| goes(s, 5.0);
        play(&mut room, &mut pages, 0..2000, walk);
        let seen = play(&mut room, &mut pages, 2000..6000, walk);
        runs_smoothly(&seen, 2000, 5.0);
        let last = seen.last().unwrap();
        let (first, second) = (&last[1][0], &last[0][0]);
        assert!(first.ride.is_none() && first.on_ground && first.shows == 1.0);
        assert_eq!(first.choice, Choice::Always(Who::ROOK));
        assert_eq!(second.choice, Choice::Zones);
        assert!(second.velocity == Vec3::ZERO && (second.at.pos.x - 20.0).abs() < 0.01);

        // Somebody else from one moment to the next, while they go on.
        let changed = |s| Me {
            choice: Choice::Always(Who::SPIRIT),
            ..walk(s)
        };
        let seen = play(&mut room, &mut pages, 6000..7000, changed);
        runs_smoothly(&seen, 6000, 5.0);
        let spirit = |s: &[Vec<Other>; 2]| s[1][0].choice == Choice::Always(Who::SPIRIT);
        let since = seen.iter().position(spirit).unwrap();
        assert!(since < 40 && seen[since..].iter().all(spirit), "{since}");

        // On the board, from another place, which counts as a leap.
        let ride = |s| Me {
            ride: Some([std::f32::consts::FRAC_PI_2, 0.5, 0.0]),
            ..goes(s, 35.0)
        };
        play(&mut room, &mut pages, 7000..9000, ride);
        let seen = play(&mut room, &mut pages, 9000..13_000, ride);
        runs_smoothly(&seen, 9000, 35.0);
        let on = seen.last().unwrap()[1][0].ride.unwrap();
        assert!((on.speed - 0.875).abs() < 0.01 && (on.bank - 0.5).abs() < 0.04);
        assert_eq!(room.stats.refused, 0);

        // Whoever flies isn't seen, but sees.
        let fly = |s| Me {
            watches: true,
            ..walk(s)
        };
        let seen = play(&mut room, &mut pages, 13_000..15_000, fly);
        let last = seen.last().unwrap();
        assert_eq!([last[0].len(), last[1].len()], [1, 0]);
    }

    #[test]
    fn a_cut_line_heals_and_nobody_is_there_twice() {
        let mut room = Room::new();
        let mut pages = [Page::new(&mut room, 0.0), Page::new(&mut room, 50.0)];
        let walk = |s| goes(s, 5.0);
        play(&mut room, &mut pages, 0..3000, walk);
        pages[0].end.0.lock().unwrap().is_cut = true;
        // Without a word the first stays as they were for a while, and then nobody is there.
        let seen = play(&mut room, &mut pages, 3000..10_000, walk);
        let gone = |p: usize| seen.iter().position(|s| s[p].is_empty()).unwrap() * 10;
        assert!((4000..5500).contains(&gone(0)), "{}", gone(0));
        assert!(gone(1) < 1000, "{}", gone(1));
        pages[0].join(&mut room, 10_000);
        play(&mut room, &mut pages, 10_000..12_000, walk);
        let seen = play(&mut room, &mut pages, 12_000..14_000, walk);
        runs_smoothly(&seen, 12_000, 5.0);
        assert!(seen.iter().all(|s| s[0].len() == 1));
    }

    /// The left ships that a page shows.
    fn left_ships(seen: &[Other]) -> Vec<&Other> {
        seen.iter().filter(|o| o.empty).collect()
    }

    /// Whoever had the helm has let go of it, and walks about elsewhere.
    fn has_left(at: [f32; 3]) -> impl Fn(f32) -> Me {
        move |s| Me {
            left: Some((WorldPos::new([0, 0], at.into()), 1.0)),
            ..goes(s, 2.0)
        }
    }

    #[test]
    fn a_ship_is_where_it_was_left_for_who_comes_later_slept_or_whose_owner_lost_the_line() {
        let there = Vec3::new(40.0, 50.0, -7.0);
        let is_there = |seen: &[Other]| {
            let ships = left_ships(seen);
            assert_eq!(ships.len(), 1, "ships");
            let s = ships[0];
            assert!(
                s.at.pos.distance(there) < 0.02 && s.shows > 0.99,
                "{:?}",
                s.at
            );
            assert!((s.ride.unwrap().yaw - 1.0).abs() < 0.01);
        };
        let mut room = Room::new();
        let mut pages = [Page::new(&mut room, 0.0), Page::new(&mut room, 5000.0)];
        // At the helm first: that is a person on a ship, and no empty one.
        let steers = |s: f32| Me {
            ride: Some([0.0, 0.2, 0.0]),
            steed: Steed::told(SHIP),
            ..goes(s, 20.0)
        };
        let seen = play(&mut room, &mut pages, 0..2000, steers);
        let last = &seen.last().unwrap()[1];
        assert!(last.len() == 1 && !last[0].empty && last[0].steed.is_some());
        let left = has_left(there.into());
        play(&mut room, &mut pages, 2000..4000, &left);
        // The second page sleeps, and meanwhile the ship is taken elsewhere, and left again.
        let away = has_left([-90.0, 20.0, 60.0]);
        let mut now = 4000;
        while now < 34_000 {
            if now % 50 == 0 {
                room.go(now);
            }
            pages[0].draw(now, &away(now as f32 / 1000.0), now % 50 == 20);
            now += 10;
        }
        // It wakes up, and has a line again as `web/live.js` gives it one.
        pages[1].join(&mut room, now);
        play(&mut room, &mut pages, now..now + 1500, &left);
        now += 1500;
        for s in play(&mut room, &mut pages, now..now + 1000, &left) {
            is_there(&s[1]);
        }
        now += 1000;
        // Somebody comes later.
        pages[1] = Page::new(&mut room, 77.0);
        pages[1].join(&mut room, now);
        play(&mut room, &mut pages, now..now + 1500, &left);
        now += 1500;
        for s in play(&mut room, &mut pages, now..now + 1000, &left) {
            is_there(&s[1]);
        }
        now += 1000;
        // Its owner's line is cut, and there again 4 s later. It never goes, and never is there twice.
        pages[0].end.0.lock().unwrap().is_cut = true;
        for s in play(&mut room, &mut pages, now..now + 4000, &left) {
            is_there(&s[1]);
        }
        now += 4000;
        pages[0].join(&mut room, now);
        for s in play(&mut room, &mut pages, now..now + 4000, &left) {
            is_there(&s[1]);
        }
        now += 4000;
        // They go for good, and it goes a while later.
        pages[0].end.0.lock().unwrap().is_cut = true;
        let seen = play(&mut room, &mut pages, now..now + 13_000, &left);
        let since = seen.iter().position(|s| left_ships(&s[1]).is_empty());
        assert!((900..1200).contains(&since.expect("it goes")), "{since:?}");
        assert_eq!(room.stats.refused, 0);
    }

    #[test]
    fn who_stands_on_somebody_elses_ship_goes_with_it() {
        let ship = Steed::told(SHIP).unwrap();
        let steers = State {
            feet: [10.0, 50.0, 0.0],
            velocity: [0.0, 0.0, 20.0],
            rides: SHIP,
            ..State::default()
        };
        let told = |id: u16, state: State| Person {
            id: Id(id),
            state,
            waves: false,
            shows: 1.0,
            ship: state.berth(),
        };
        let mut fleet = Fleet::default();
        fleet.hear(Id(4), told(4, steers).ship, 0.0);
        let here = self::ship(&fleet.all()[0], 1.0).unwrap();
        assert!(!here.empty && here.steed == ship);
        // Somebody else stands 1 m before its middle, on a page that has it 5 m further back.
        let rides_along = State {
            feet: [10.0, 50.3, -4.0],
            deck: Some(Deck {
                number: ship_of(Id(4)),
                feet: [0.0, 0.3, 1.0],
                turn: 0.0,
            }),
            ..State::default()
        };
        let decks = |cell: [i32; 2], n: u16| (n == ship_of(Id(4))).then(|| here.deck(cell));
        let seen = other(&told(5, rides_along), &decks);
        assert!(seen.at.pos.distance(Vec3::new(10.0, 50.3, 1.0)) < 0.01);
    }

    #[test]
    fn only_a_page_from_this_computer_asks() {
        assert!(may_ask("localhost") && may_ask("127.0.0.1"));
        for host in [
            "",
            "example.org",
            "localhost.example.org",
            "127.0.0.1.example.org",
            "192.168.0.2",
        ] {
            assert!(!may_ask(host), "{host}");
        }
    }

    #[test]
    fn another_version_is_the_end() {
        let mut people = People::default();
        let id = Id(1);
        let ours = Welcome {
            version: VERSION,
            id,
        };
        let theirs = Welcome {
            version: VERSION + 1,
            id,
        };
        assert_eq!(people.hear(&ours.write(), 0.0, [0, 0]), Said::Right);
        assert_eq!(
            people.hear(&theirs.write(), 0.0, [0, 0]),
            Said::OtherVersion
        );
        assert_eq!(people.hear(&[1, 2, 3], 0.0, [0, 0]), Said::Right);
    }

    /// Turns, rises and goes along a circle at 10 m/s, by the world's clock: as bad as a deck can be.
    fn deck(seconds: f64) -> Pose {
        let a = (seconds * 0.25).rem_euclid(std::f64::consts::TAU) as f32;
        Pose {
            turn: Quat::from_rotation_y(a),
            pos: Vec3::new(a.sin() * 40.0, 20.0 + a.cos() * 8.0, a.cos() * 40.0),
        }
    }

    /// A page with its own clock and its own line. Every message takes `takes` to `takes + 8` ms.
    struct Tab {
        people: People,
        end: End,
        began: f64,
        takes: f64,
        to_room: VecDeque<(f64, Vec<u8>)>,
        to_page: VecDeque<(f64, Vec<u8>)>,
        asks_at: f64,
        asked: u32,
        seed: u32,
        time: f64,
        clock: net::Follows,
        /// One's own ship in this picture.
        ship: Option<Pose>,
    }
    impl Tab {
        fn dice(&mut self) -> f64 {
            self.seed = self
                .seed
                .wrapping_mul(1_664_525)
                .wrapping_add(1_013_904_223);
            f64::from(self.seed >> 8) / f64::from(1 << 24)
        }
        fn open(room: &mut Room, ms: u32, began: f64, takes: f64, seed: u32) -> Tab {
            let end = End::default();
            let hello = Hello::OURS.write().to_vec();
            let mut tab = Tab {
                people: People::default(),
                end: end.clone(),
                began,
                takes,
                to_room: VecDeque::new(),
                to_page: VecDeque::new(),
                asks_at: f64::from(ms) + 1.0,
                asked: 0,
                seed,
                time: 0.0,
                clock: net::Follows::default(),
                ship: None,
            };
            tab.people.began = -7e9;
            tab.to_room.push_back((f64::from(ms) + tab.takes, hello));
            room.enter(Box::new(end), ms);
            tab
        }
        /// What is on its way in this millisecond, and an ask as `web/live.js` does it.
        fn carry(&mut self, ms: f64) {
            if ms >= self.asks_at {
                self.asked += 1;
                let rest = if self.asked < 10 { 100.0 } else { 1000.0 };
                self.asks_at = ms + rest + self.dice() * 50.0;
                let sent = ms + self.began - 7e9;
                self.to_room
                    .push_back((ms + self.takes, net::Ask { sent }.write().to_vec()));
            }
            let wait = self.takes + self.dice() * 8.0;
            let mut line = self.end.0.lock().unwrap();
            while let Some(m) = line.to_page.pop_front() {
                self.to_page.push_back((ms + wait, m));
            }
            while self.to_room.front().is_some_and(|m| m.0 <= ms) {
                line.to_room.extend(self.to_room.pop_front().map(|m| m.1));
            }
        }
        /// A picture, 120 a second, in which `me` depends on this page's deck.
        fn draw(&mut self, ms: f64, me: impl Fn(Pose) -> Me) -> (Pose, Vec<Other>) {
            let (now, dt) = (ms + self.began, 1.0 / 120.0);
            while self.to_page.front().is_some_and(|m| m.0 <= ms) {
                let m = self.to_page.pop_front().unwrap().1;
                assert_eq!(self.people.hear(&m, now, [0, 0]), Said::Right);
            }
            self.time += dt;
            let clock = self.clock.go(self.time, dt, self.people.time(now));
            let (own, mut b) = (deck(clock), [0; Mine::MOST_BYTES]);
            let len = self.people.say(&me(own), now, &mut b);
            if self.asked > 0 && ms as u32 % 50 < 9 {
                self.to_room.push_back((ms + self.takes, b[..len].to_vec()));
            }
            let ship = self.ship;
            let decks = |_: [i32; 2], n: u16| match n {
                4 => Some(own),
                OWN_SHIP => ship,
                _ => None,
            };
            (own, self.people.others(now, &decks).to_vec())
        }
    }

    #[test]
    fn somebody_stands_and_walks_on_a_ship_that_another_page_steers() {
        let mut room = Room::new();
        // 80 ms there and back for who steers, and 60 for who stands on the deck.
        let mut helm = Tab::open(&mut room, 0, 5_000.0, 40.0, 1);
        let mut guest = Tab::open(&mut room, 0, 31_000.0, 30.0, 2);
        let steed = Steed::told(SHIP).unwrap();
        let mut touch = touch::Touch::new();
        let mut walker = None::<touch::Walker>;
        let up = Vec3::Y * touch::EYES;
        let (mut off, mut slid, mut ends) = (0.0f32, 0.0f32, [f32::MAX, f32::MIN]);
        let mut stood = None::<Vec3>;
        for ms in 0..20_000u32 {
            let real = f64::from(ms);
            helm.carry(real);
            guest.carry(real);
            if ms % 50 == 0 {
                room.go(ms);
            }
            if ms * 3 % 25 >= 3 {
                continue;
            }
            // 15 m/s round a curve, up and down.
            let t = ms as f32 / 1000.0;
            let a = t * 15.0 / 40.0;
            let feet = Vec3::new(a.sin() * 40.0, 50.0 + (t * 0.6).sin() * 6.0, a.cos() * 40.0);
            let climbs = (t * 0.6).cos() * 3.6;
            let velocity = Vec3::new(a.cos() * 15.0, climbs, -a.sin() * 15.0);
            let yaw = velocity.x.atan2(velocity.z);
            let deck = touch::ship_deck(feet, velocity, yaw, 0.3);
            helm.ship = Some(deck);
            let steers = Me {
                at: WorldPos::new([0, 0], feet),
                velocity,
                ride: Some([yaw, 0.3, 0.0]),
                steed: Some(steed),
                ..me()
            };
            let seen = helm.draw(real, |_| steers).1;

            // The guest's page: where it has that ship, there one stands.
            let here = guest.people.ships.first().map(|s| (s.id, s.deck([0, 0])));
            let middle = WorldPos::new([0, 0], Vec3::ZERO);
            let looks = Me {
                at: WorldPos::new([0, 0], Vec3::Y * 50.0),
                ..me()
            };
            let stands = walker.map_or(looks, |w| Me {
                at: WorldPos::new([0, 0], w.feet()),
                velocity: w.velocity(),
                deck: here.map(|(id, pose)| (ship_of(id), middle, pose)),
                turned: w.moved_by_it()[0],
                ..me()
            });
            guest.draw(real, |_| Me {
                watches: walker.is_none(),
                ..stands
            });
            let Some(s) = guest.people.ships.first() else {
                assert!(ms < 1_500, "no ship after {ms} ms");
                continue;
            };
            let (number, pose) = (ship_of(s.id), s.deck([0, 0]));
            touch.set_time(real / 1000.0);
            touch.put_ship(number, real / 1000.0, pose);
            if ms < 2_000 {
                continue;
            }
            let w = walker.get_or_insert_with(|| {
                let on = pose.pos + pose.turn * Vec3::new(0.0, 0.35, 0.3);
                touch::Walker::new(on + up, Vec3::ZERO)
            });
            // Now and then some steps to the bow or back.
            let walks = ms > 6_000 && ms % 2_000 < 150;
            let way = pose.turn * Vec3::Z * if ms % 4_000 < 2_000 { 1.0 } else { -1.0 };
            let wish = touch::Wish {
                way: if walks { way.with_y(0.0) } else { Vec3::ZERO },
                ..Default::default()
            };
            w.go(&touch, &[], wish, 1.0 / 120.0);
            let local = pose.turn.inverse() * (w.feet() - pose.pos);
            if ms < 4_000 {
                continue;
            }
            assert!(w.rides_along(), "{ms}: they are at {local}");
            // Still for a while: so both pages have them in the same place on the deck.
            if ms % 2_000 > 1_000 {
                let is = seen.first().expect("the guest").at.pos;
                let is = deck.turn.inverse() * (is - deck.pos);
                off = off.max(is.distance(local));
                let was = stood.get_or_insert(local);
                slid = slid.max(was.distance(local));
            } else {
                stood = None;
            }
            ends = [ends[0].min(local.z), ends[1].max(local.z)];
        }
        let walked = ends[1] - ends[0];
        eprintln!("{off} m between both pages, slid {slid} m, walked {walked} m");
        assert!(
            off < 0.08 && slid < 0.05 && walked > 0.3,
            "{off} {slid} {walked}"
        );
        assert_eq!(room.stats.refused, 0);
    }

    #[test]
    fn a_wave_is_seen_within_a_fifth_of_a_second_and_a_name_before_it() {
        let mut room = Room::new();
        // 60 ms there and back for each.
        let mut one = Tab::open(&mut room, 0, 5_000.0, 30.0, 1);
        let mut other = Tab::open(&mut room, 0, -31_000.0, 30.0, 2);
        let name = Name::of("Quiet Otter").unwrap();
        let mut b = [0; net::Called::MOST_BYTES];
        let len = net::Called { name }.write(&mut b);
        one.to_room.push_back((31.0, b[..len].to_vec()));
        let camel = Steed::told(3);
        for (rides, from) in [(false, 5_000u32), (true, 12_000)] {
            let (mut seen, mut ends, mut most) = (None, 0, 0.0f32);
            for ms in from - 5_000..from + 5_000 {
                let real = f64::from(ms);
                one.carry(real);
                other.carry(real);
                if ms % 50 == 0 {
                    room.go(ms);
                }
                if ms * 3 % 25 >= 3 {
                    continue;
                }
                let waves = (from..from + 2_400).contains(&ms);
                let at = |x: f32| Me {
                    at: WorldPos::new([0, 0], Vec3::new(x, 0.0, 0.0)),
                    velocity: Vec3::ZERO,
                    ..me()
                };
                one.draw(real, |_| Me {
                    stance: if waves { Stance::Waves } else { Stance::Plain },
                    steed: camel.filter(|_| rides),
                    ride: rides.then_some([0.5, 0.0, 0.0]),
                    ..at(0.0)
                });
                let sees = other.draw(real, |_| at(3.0)).1;
                if ms < from - 1_000 {
                    continue;
                }
                let o = sees.first().expect("somebody");
                assert!(o.name == Some(name) && o.stance == Stance::Plain);
                assert_eq!(o.steed.is_some(), rides);
                if let Some(t) = o.waves {
                    seen.get_or_insert(ms);
                    (ends, most) = (ms, most.max(t));
                }
            }
            let late = [seen.expect("no wave") - from, ends - from - 2_400];
            eprintln!(
                "a wave is seen after {} ms and ends after {} ms, {most:.2} s long",
                late[0], late[1]
            );
            assert!(late.iter().all(|l| *l < 200) && (2.2..2.6).contains(&most));
        }
        assert_eq!(room.stats.refused, 0);
    }

    #[test]
    fn two_who_join_40_s_apart_have_each_deck_at_the_same_place_and_nobody_slides() {
        let mut room = Room::new();
        // Their clocks differ, and so does how long the way is: 80 ms there and back, and none.
        let mut first = Tab::open(&mut room, 0, 5_000.0, 40.0, 1);
        let mut second = None::<Tab>;
        let on = |feet: Vec3| {
            move |own: Pose| Me {
                at: WorldPos::new([0, 0], own.pos + own.turn * feet),
                velocity: Vec3::ZERO,
                deck: Some((4, WorldPos::new([0, 0], Vec3::ZERO), own)),
                ..me()
            }
        };
        let places = [Vec3::new(2.0, 0.5, -3.0), Vec3::new(-1.0, 0.5, 4.0)];
        let (mut at_first, mut most, mut slid, mut pictures) = (0.0f32, 0.0f32, 0.0f32, 0);
        let mut was = [f64::NEG_INFINITY; 2];
        for ms in 0..70_000u32 {
            if ms == 40_000 {
                second = Some(Tab::open(&mut room, ms, -31_000.0, 0.0, 2));
            }
            let real = f64::from(ms);
            for tab in [Some(&mut first), second.as_mut()].into_iter().flatten() {
                tab.carry(real);
            }
            if ms % 50 == 0 {
                room.go(ms);
            }
            if ms * 3 % 25 >= 3 {
                continue;
            }
            let (own, seen) = first.draw(real, on(places[0]));
            let Some(second) = &mut second else { continue };
            let (theirs, sees) = second.draw(real, on(places[1]));
            // It never goes back once they have joined.
            let clocks = [&first, second].map(|t| t.time + t.clock.ahead);
            if ms > 41_000 {
                assert!(clocks[0] > was[0] && clocks[1] > was[1], "{ms}");
            }
            was = clocks;
            let apart = own.pos.distance(theirs.pos);
            if (40_500..42_000).contains(&ms) {
                at_first = at_first.max(apart);
            }
            if ms < 45_000 {
                continue;
            }
            most = most.max(apart);
            let [a, b] = [&seen[..], &sees[..]].map(|s| s.first().expect("somebody"));
            for (o, place, deck) in [(a, places[1], own), (b, places[0], theirs)] {
                let due = WorldPos::new([0, 0], deck.pos + deck.turn * place);
                slid = slid.max(o.at.from(due).length());
            }
            pictures += 1;
        }
        eprintln!("decks {at_first} m apart at first, then {most}; {slid} m from where they stand");
        assert!(
            pictures > 2900 && at_first < 0.5 && most < 0.05,
            "{pictures}, {at_first}, {most}"
        );
        assert!(slid < 0.03, "{slid}");
        assert_eq!(room.stats.refused, 0);
    }
}
