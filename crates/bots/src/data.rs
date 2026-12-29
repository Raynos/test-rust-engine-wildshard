//! The world as far as bots need it: what is solid in each kind of zone, and what there is to do there.

use client::steeds::{Spot, Steed};
use client::traits::Told;
use client::who::Who;
use format::solid::{SLOT, Solid};
use format::world::zone_name;
use format::worldfile::{WORLD_MAJOR, WorldFront};
use format::zone::{SOLIDS, Unpacker, ZONE_MAJOR, ZoneFile};
use format::{ClipKey, Mover};
use glam::Vec3;
use std::collections::HashMap;
use std::path::Path;
use std::sync::Mutex;
use touch::mover::Pose;
use touch::{Ask, AtHome, Carries, Loose, Mount, Near, OnWater, Pages, Touch, Water, Winds, ZONES};

/// Metres between the middles of two cells.
pub const PITCH: f32 = format::GROUND_CELL;
/// So near to a cell's end, what is solid in the next one matters.
const EDGE: f32 = 60.0;
/// Metres of a square in which winds are looked up.
const SQUARE: f32 = 8.0;
/// A lift waits at least so many seconds, or nobody gets on.
const WAITS: f64 = 3.0;
/// Seconds between two looks at where a lift is.
const LOOKS: f64 = 0.25;
/// Metres that it may bob up and down and still stand.
const BOBS: f32 = 0.12;
/// Metres round a place that throws people into the air which nobody walks over by chance.
const THROWS: f32 = 3.0;
/// Metres of a wind's line in which it takes somebody who stands, a metre less than the physics has, and how strong it is
/// where it surely does. In its last metres it takes nobody.
const MOUTH: f32 = 11.0;
const LIFTS: f32 = 0.4;
const ENDS: f32 = 15.0;

/// Something to climb hand over hand.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Ladder {
    pub foot: Vec3,
    pub head: Vec3,
    /// Level, from the wall to whoever climbs.
    pub out: Vec3,
}

/// Where a lift stands still.
#[derive(Clone, Copy, Debug)]
pub struct Stop {
    /// Seconds of its round.
    pub from: f64,
    pub until: f64,
    pub pose: Pose,
}

/// Something that moves and stops, so people can get on and off.
#[derive(Clone, Debug)]
pub struct Lift {
    /// Its number for `Touch::deck`.
    pub number: usize,
    pub name: String,
    pub period: f64,
    /// The box round its shape, from its own middle.
    pub ends: [Vec3; 2],
    pub stops: Vec<Stop>,
}

impl Lift {
    /// Rather a ferry: somewhere it is far from its first stop, and not only above it.
    pub fn goes_far(&self) -> bool {
        let first = self.stops[0].pose.pos;
        self.stops
            .iter()
            .any(|s| (s.pose.pos - first).with_y(0.0).length() > 15.0)
    }
}

fn square(at: Vec3) -> [i32; 2] {
    [at.x, at.z].map(|v| (v / SQUARE).floor() as i32)
}

/// What there is in a zone, in its own metres.
#[derive(Clone, Debug, Default)]
pub struct Spots {
    pub ladders: Vec<Ladder>,
    pub lifts: Vec<Lift>,
    pub crates: Vec<Vec3>,
    /// Places, and how far round each and how high over it nobody goes: what throws people, and ground without a way on.
    pub shun: Vec<(Vec3, f32, f32)>,
    /// Winds that go along a line, piece by piece.
    streams: Vec<Stream>,
    /// Which of those may matter in each square of `SQUARE` metres, whatever the height.
    blown: HashMap<[i32; 2], Vec<u32>>,
}

/// A piece of a wind's line, as the physics has it (`wind.rs`). It takes whoever has no ground under them, and so also who
/// swims or rides, since they leave the ground at every hump. Who stands is taken only at its mouth, and only if they go its way.
#[derive(Clone, Copy, Debug)]
pub struct Stream {
    pub ends: [Vec3; 2],
    pub round: f32,
    /// Metres of the line before it, and of all of it.
    pub gone: f32,
    pub long: f32,
    /// In its last metres it takes nobody any more.
    pub fades: f32,
    /// Of two that take somebody at once the higher one does.
    pub rank: f32,
    /// Where the line ends.
    pub lands: Vec3,
}
impl Stream {
    /// How far off its middle a place is, and how many metres along the whole line.
    fn at(&self, at: Vec3) -> (f32, f32) {
        let [a, b] = self.ends;
        let way = b - a;
        let part = ((at - a).dot(way) / way.length_squared().max(1e-6)).clamp(0.0, 1.0);
        (at.distance(a + way * part), self.gone + part * way.length())
    }

    /// Whether it may take somebody there who has no ground under them.
    pub fn takes(&self, at: Vec3) -> bool {
        self.at(at).0 < self.round + 0.5
    }

    /// How surely it takes somebody who stands there and goes this way, if it does.
    fn lifts(&self, at: Vec3, way: Vec3) -> Option<f32> {
        if self.gone > MOUTH {
            return None;
        }
        let (off, gone) = self.at(at);
        let along = way.dot((self.ends[1] - self.ends[0]).normalize_or_zero());
        let across = 1.0 - (off / self.round).min(1.0).powf(2.5);
        let strong = across * (gone / 8.0 + 0.35).min(1.0);
        let takes = gone < MOUTH && self.long - gone > self.fades && along > 0.5 && strong > LIFTS;
        takes.then_some(strong + self.rank + 0.5 * along)
    }
}
impl Spots {
    fn adds(&mut self, piece: Stream) {
        let [a, b] = piece.ends;
        let room = Vec3::splat(piece.round + 2.0);
        let (low, high) = (square(a.min(b) - room), square(a.max(b) + room));
        for x in low[0]..=high[0] {
            for z in low[1]..=high[1] {
                let all = self.blown.entry([x, z]).or_default();
                all.push(self.streams.len() as u32);
            }
        }
        self.streams.push(piece);
    }

    fn by(&self, at: Vec3) -> impl Iterator<Item = &Stream> {
        let all = self.blown.get(&square(at)).into_iter().flatten();
        all.map(|i| &self.streams[*i as usize])
    }

    /// Whether a wind takes who isn't on the ground there.
    pub fn is_blown(&self, at: Vec3) -> bool {
        self.by(at).any(|s| s.takes(at))
    }

    /// Whether there may be a wind's mouth a step from there.
    pub fn is_by_mouth(&self, at: Vec3) -> bool {
        let near = |s: &Stream| s.gone <= MOUTH && s.at(at).0 < s.round + 2.0;
        self.by(at).any(near)
    }

    /// Where the wind puts somebody down who stands at a place and goes this way, if one takes them for sure.
    pub fn blows(&self, at: Vec3, way: Vec3) -> Option<Vec3> {
        let sure = |s: &Stream| Some((s.lifts(at, way)?, s.lands));
        let all = self.by(at).filter_map(sure);
        all.max_by(|a, b| a.0.total_cmp(&b.0)).map(|s| s.1)
    }
}

pub struct Kind {
    /// Of the zone's file, without its ending.
    pub name: String,
    /// The tables of what is solid, and each page of it. Empty if nothing is, or the file isn't here.
    tables: Vec<u32>,
    packs: Vec<Box<[u8]>>,
    /// The pages aren't packed: for tests.
    raw: bool,
    pub spots: Spots,
    winds: Option<Winds>,
    water: Option<Water>,
    carries: Option<Carries>,
    loose: Option<Loose>,
    /// Somebody else has what is solid in it: see `World::wants`.
    asks: bool,
    /// The first half of its file's `root_hash`.
    pub root: Option<[u8; 16]>,
    /// Who lives there, and how steep one walks there: `World::meet`.
    pub hero: Option<Who>,
    pub steepest: Option<f32>,
}

/// What is solid, as somebody may ask for it.
pub type Wants = Vec<Ask>;

/// Where `ZoneHead::root_hash` begins in a zone's file: it is the last field.
pub const ROOT: usize = 224;

pub struct World {
    pub kinds: Vec<Kind>,
    cells: Vec<u32>,
    half: i32,
    /// The cells that bots go to.
    pub allowed: Vec<[i32; 2]>,
    /// The zone where all of them come together, by name.
    home: Option<String>,
    /// What went wrong and doesn't matter much.
    pub notes: Vec<String>,
    /// Nobody has a mount, since each kind of it would have to be loaded for that.
    pub only_boards: bool,
    /// Solid shapes of zones of `Kind::told` that whoever has them should bring.
    wants: Mutex<Wants>,
}

fn aligned(bytes: &[u8]) -> Vec<u128> {
    let mut words = vec![0u128; bytes.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<_, u8>(&mut words)[..bytes.len()].copy_from_slice(bytes);
    words
}

/// The names of the kinds, and which one each cell has.
fn plan(bytes: &[u8]) -> Result<(Vec<String>, Vec<u32>), format::Error> {
    let words = aligned(bytes);
    let bytes = &bytemuck::cast_slice::<_, u8>(&words)[..bytes.len()];
    let of = |cells: &[format::world::WorldCell]| cells.iter().map(|c| c.shard).collect();
    if bytes.get(8..10) == Some(&WORLD_MAJOR.to_le_bytes()) {
        let front = WorldFront::read(bytes)?;
        return Ok((front.names, of(&front.cells)));
    }
    let world = format::world::World::parse(bytes)?;
    let name = |s: &format::world::WorldShard| {
        String::from_utf8_lossy(&s.name)
            .trim_end_matches('\0')
            .to_string()
    };
    Ok((world.shards.iter().map(name).collect(), of(world.cells)))
}

impl Kind {
    pub fn empty(name: &str) -> Kind {
        Kind {
            name: name.into(),
            tables: Vec::new(),
            packs: Vec::new(),
            raw: false,
            spots: Spots::default(),
            winds: None,
            water: None,
            carries: None,
            loose: None,
            asks: false,
            root: None,
            hero: None,
            steepest: None,
        }
    }

    /// A zone without its file: what the world's texts say of it, and what moves in it. What is solid there comes when
    /// somebody asks for it.
    pub fn told(
        name: &str,
        [winds, water, carries]: [&str; 3],
        movers: &[Mover],
        keys: &[ClipKey],
        notes: &mut Vec<String>,
    ) -> Kind {
        let mut kind = Kind::empty(name);
        kind.asks = true;
        kind.hear([winds, water, carries], notes);
        if let Some(c) = &mut kind.carries {
            c.tie(movers, keys);
            kind.spots.lifts = lifts(name, c, notes);
        }
        kind
    }

    /// What the world's texts say of it.
    fn hear(&mut self, [winds, water, carries]: [&str; 3], notes: &mut Vec<String>) {
        let mut odd = |what: &str, e: String| notes.push(format!("{}: {what}: {e}", self.name));
        if let Some(t) = part(winds, &self.name) {
            read_winds(t, &mut self.spots);
            self.winds = Winds::read(t).map_err(|e| odd("winds", e)).ok();
            let loose = Loose::read_all(&format!("zone {}\n{t}", self.name));
            for (_, l) in loose.map_err(|e| odd("crates", e)).unwrap_or_default() {
                self.spots.crates = (0..l.len()).map(|i| l.place(i)).collect();
                self.loose = Some(l);
            }
        }
        if let Some(t) = part(water, &self.name) {
            self.water = Water::read(t).map_err(|e| odd("water", e)).ok();
        }
        if let Some(t) = part(carries, &self.name) {
            self.carries = Carries::read(t).map_err(|e| odd("carries", e)).ok();
        }
    }

    /// For the crates that everybody shares: `server::yards::Yards::add`.
    pub fn shared(&self) -> Option<(Loose, Option<Carries>, Option<Water>)> {
        Some((
            self.loose.clone()?,
            self.carries.clone(),
            self.water.clone(),
        ))
    }

    /// What is solid in a zone file of the new form, and what moves in it is tied to what carries people.
    fn read(&mut self, file: &[u8], notes: &mut Vec<String>) -> Result<(), String> {
        let words = aligned(file);
        let bytes = &bytemuck::cast_slice::<_, u8>(&words)[..file.len()];
        if bytes.get(8..10) != Some(&ZONE_MAJOR.to_le_bytes()) {
            return Err("this zone file is of the old form".into());
        }
        let say = |e: format::Error| e.to_string();
        let z = ZoneFile::read(bytes).map_err(say)?;
        let Some(solid) = z.solid().map_err(say)? else {
            return Err("nothing is solid in it".into());
        };
        let mut u = Unpacker::default();
        let packs =
            (0..solid.pages.len()).map(|i| Ok(z.pack(SOLIDS, i, &mut u).map_err(say)?.into()));
        self.packs = packs.collect::<Result<_, String>>()?;
        let four = z.solid_bytes().map_err(say)?.as_chunks::<4>().0;
        self.tables = four.iter().map(|w| u32::from_le_bytes(*w)).collect();
        if let Some(c) = &mut self.carries {
            let things = z.things().map_err(say)?;
            c.tie(things.movers, things.clip_keys);
            self.spots.lifts = lifts(&self.name, c, notes);
        }
        Ok(())
    }

    /// Shapes that are made up, for tests: tables, and pages as `Solid::finish` takes them.
    pub fn made(name: &str, tables: Vec<u32>, packs: Vec<Box<[u8]>>) -> Kind {
        Kind {
            tables,
            packs,
            raw: true,
            ..Kind::empty(name)
        }
    }

    /// The mounts of its own.
    pub fn mounts(&self) -> &[AtHome] {
        self.winds.as_ref().map_or(&[], |w| w.mounts())
    }
    /// The one of them that bots ride over land. Where there is none they have their boards.
    pub fn steed(&self) -> Option<&'static Mount> {
        let can = |s: &Steed| s.mount.water != OnWater::Floats && s.mount.flies.is_none();
        Steed::of(self.mounts(), Spot::Land, can).map(|s| s.mount)
    }
    /// Metres of water that it wades through. None: it goes over water, as boards do.
    pub fn wades(&self) -> Option<f32> {
        match self.steed()?.water {
            OnWater::Wades(deep) => Some(deep),
            _ => None,
        }
    }
    pub fn is_solid(&self) -> bool {
        self.asks || !self.packs.is_empty()
    }
}

/// Where each mover of a zone stands still, if it does so in two places at least.
fn lifts(zone: &str, c: &Carries, notes: &mut Vec<String>) -> Vec<Lift> {
    let mut all = Vec::new();
    for (number, (name, period, first, ends)) in c.list(0.0).into_iter().enumerate() {
        let period = f64::from(period);
        let count = (period / LOOKS).floor() as usize;
        if !(4.0..600.0).contains(&period) {
            continue;
        }
        let pose = |k: usize| c.list(k as f64 * LOOKS)[number].2;
        let mut stops: Vec<Stop> = Vec::new();
        let (mut since, mut at, mut longest) = (0, first, 0.0f64);
        for k in 1..=count {
            let now = pose(k);
            if k < count && now.pos.distance(at.pos) < BOBS && now.turn.dot(at.turn).abs() > 0.9999
            {
                continue;
            }
            let (from, until) = (since as f64 * LOOKS, (k - 1) as f64 * LOOKS);
            longest = longest.max(until - from);
            if until - from >= WAITS {
                stops.push(Stop {
                    from,
                    until,
                    pose: at,
                });
            }
            (since, at) = (k, now);
        }
        let apart = |s: &Stop| s.pose.pos.distance(stops[0].pose.pos) > 2.0;
        if stops.len() > 1 && stops.iter().any(apart) {
            all.push(Lift {
                number,
                name,
                period,
                ends,
                stops,
            });
        } else {
            notes.push(format!(
                "{zone}: {name} is no lift for bots: of its {period:.1} s it stands {longest:.1} s at most, in {} places",
                stops.len()
            ));
        }
    }
    all
}

/// From the text of the winds: what the physics keeps to itself.
fn read_winds(text: &str, spots: &mut Spots) {
    for line in text.lines() {
        let mut words = line.split_ascii_whitespace();
        let (Some(what), Some(_)) = (words.next(), words.next()) else {
            continue;
        };
        let n: Vec<f32> = words.filter_map(|w| w.parse().ok()).collect();
        let at = |i: usize| Vec3::from_slice(&n[i..i + 3]);
        match (what, n.len()) {
            ("ladder", 9) => {
                let out = Vec3::new(n[6], 0.0, n[7]).normalize_or(Vec3::Z);
                spots.ladders.push(Ladder {
                    foot: at(0),
                    head: at(3),
                    out,
                });
            }
            ("blast", 8..) => spots.shun.push((at(0) - Vec3::Y, THROWS, 4.0)),
            ("lift", 6..) => spots
                .shun
                .push((at(0) - Vec3::Y, n[4] + 1.0, n[3] - n[1] + 2.0)),
            ("stream", 12..) => {
                let line = n[6..].as_chunks::<3>().0;
                let ends = || line.windows(2).map(|p| [p[0], p[1]].map(Vec3::from));
                let long = ends().map(|[a, b]| a.distance(b)).sum();
                let mut gone = 0.0;
                for ends in ends() {
                    spots.adds(Stream {
                        ends,
                        round: n[0],
                        gone,
                        long,
                        fades: n[3].max(ENDS),
                        rank: n[4],
                        lands: Vec3::from(line[line.len() - 1]),
                    });
                    gone += ends[0].distance(ends[1]);
                }
            }
            ("lost" | "hard", 5) => spots.shun.push((at(0), n[3], n[4])),
            _ => {}
        }
    }
}

/// Hands over an answer. None: it can't be had.
pub fn put(pages: &mut Pages, ask: Ask, words: Option<&[u32]>) {
    match ask {
        Ask::Tables { zone } => {
            pages.put_tables(zone, bytemuck::cast_slice(words.unwrap_or_default()))
        }
        Ask::Page { zone, page } => pages.put_page(zone, page, words),
    }
}

/// The part of a text of many zones that is about one.
fn part<'a>(text: &'a str, name: &str) -> Option<&'a str> {
    let all = text.strip_prefix("zone ")?;
    let one = |t: &'a str| t.split_once('\n').filter(|t| t.0.trim() == name);
    all.split("\nzone ").find_map(one).map(|t| t.1)
}

/// A file as it is, or as it goes online: packed.
pub fn plain(file: &Path) -> Result<Vec<u8>, String> {
    client::pieces::unpacked(std::fs::read(file).map_err(|e| e.to_string())?)
}

/// The kinds of zones of a world, each with the first cell that has it.
pub fn homes(data: &Path, name: &str) -> Result<Vec<(String, [i32; 2])>, String> {
    let file = data.join(format!("{name}.wsworld"));
    let bytes = plain(&file).map_err(|e| format!("{}: {e}", file.display()))?;
    let (names, cells) = plan(&bytes).map_err(|e| format!("{name}.wsworld: {e}"))?;
    let side = (cells.len() as f64).sqrt() as i32;
    let home = |(kind, zone): (usize, &String)| {
        let i = cells.iter().position(|c| *c as usize == kind)? as i32;
        let cell = [i % side - side / 2, i / side - side / 2];
        Some((zone_name(zone).to_string(), cell))
    };
    Ok(names.iter().enumerate().filter_map(home).collect())
}

/// The world's texts, `name.winds`, `name.water` and `name.carries`: empty where there is none.
pub fn texts(data: &Path, name: &str) -> [String; 3] {
    ["winds", "water", "carries"].map(|ending| text(data, name, ending))
}
/// One of a world's texts, also `traits`. Empty if there is none.
pub fn text(data: &Path, name: &str, ending: &str) -> String {
    let bytes = plain(&data.join(format!("{name}.{ending}")));
    bytes.map_or(String::new(), |b| String::from_utf8_lossy(&b).into_owned())
}

/// `hash16` of what those say of a zone.
pub fn told(texts: [&str; 3], zone: &str) -> [u8; 16] {
    let mut all = String::new();
    for text in texts {
        // An empty line at the end, by the zone's place in the file, is no change.
        all += part(text, zone).unwrap_or_default().trim_end();
        all.push('\0');
    }
    format::hash16(all.as_bytes())
}

impl World {
    /// From the folder with the zone files. Bots stay `wide` cells round `home`, and only in so many kinds of zone at
    /// once as the physics keeps open.
    pub fn open(data: &Path, name: &str, home: [i32; 2], wide: i32) -> Result<World, String> {
        let read = |name: String| plain(&data.join(&name)).map_err(|e| format!("{name}: {e}"));
        let file = read(format!("{name}.wsworld"))?;
        let (names, cells) = plan(&file).map_err(|e| format!("{name}.wsworld: {e}"))?;
        drop(file);
        let mut world = World::of(
            names.iter().map(|n| Kind::empty(zone_name(n))).collect(),
            cells,
        );
        world.stay(home, wide);
        world.meet(&text(data, name, "traits"));
        let [winds, water, carries] = texts(data, name);
        let used: Vec<usize> = world
            .allowed
            .iter()
            .filter_map(|c| world.kind(*c))
            .collect();
        for (_, kind) in world
            .kinds
            .iter_mut()
            .enumerate()
            .filter(|k| used.contains(&k.0))
        {
            kind.hear([&winds, &water, &carries], &mut world.notes);
            // The whole file is read, and only what is solid is kept.
            let solid = read(format!("{}.wshard", kind.name)).and_then(|b| {
                kind.root = b.get(ROOT..ROOT + 16).and_then(|r| r.try_into().ok());
                kind.read(&b, &mut world.notes)
            });
            if let Err(e) = solid {
                world.notes.push(format!("{}: {e}", kind.name));
            }
        }
        world.allowed = world
            .allowed
            .iter()
            .copied()
            .filter(|c| world.kind(*c).is_some_and(|k| world.kinds[k].is_solid()))
            .collect();
        if world.allowed.is_empty() {
            return Err(format!(
                "nothing to stand on round {home:?}: {}",
                world.notes.join("; ")
            ));
        }
        Ok(world)
    }

    /// A world of these cells, row by row from north to south.
    pub fn of(kinds: Vec<Kind>, cells: Vec<u32>) -> World {
        let side = (cells.len() as f64).sqrt() as i32;
        World {
            kinds,
            cells,
            half: side / 2,
            allowed: Vec::new(),
            home: None,
            notes: Vec::new(),
            only_boards: false,
            wants: Mutex::default(),
        }
    }

    /// Bots may go to all cells within `wide` of `home` whose zones are here, and to no others.
    pub fn allow(&mut self, home: [i32; 2], wide: i32) {
        self.allowed.clear();
        self.stay(home, wide);
        let mut all = std::mem::take(&mut self.allowed);
        all.retain(|c| self.kind(*c).is_some_and(|k| self.kinds[k].is_solid()));
        self.allowed = all;
    }

    /// What somebody should bring: `pages.put_tables` or `put_page`, of each `Touch` that bots have.
    pub fn wants(&self) -> Wants {
        let all = self.wants.lock();
        std::mem::take(&mut *all.unwrap_or_else(|e| e.into_inner()))
    }

    /// Chooses the cells that bots go to: the nearest first, as long as there aren't too many kinds.
    pub fn stay(&mut self, home: [i32; 2], wide: i32) {
        let mut near: Vec<[i32; 2]> = (-wide..=wide)
            .flat_map(|x| (-wide..=wide).map(move |z| [home[0] + x, home[1] + z]))
            .collect();
        near.sort_by_key(|c| (c[0] - home[0]).pow(2) + (c[1] - home[1]).pow(2));
        let mut open: Vec<usize> = Vec::new();
        for c in near {
            let Some(k) = self.kind(c) else { continue };
            if !open.contains(&k) {
                if open.len() == ZONES {
                    continue;
                }
                open.push(k);
            }
            self.allowed.push(c);
        }
    }

    pub fn kind(&self, cell: [i32; 2]) -> Option<usize> {
        let side = 2 * self.half + 1;
        let [x, z] = cell.map(|c| c + self.half);
        let inside = (0..side).contains(&x) && (0..side).contains(&z);
        let k = *self.cells.get(inside.then_some((z * side + x) as usize)?)? as usize;
        (k < self.kinds.len()).then_some(k)
    }

    /// What the world's traits say: who lives where, and where people meet.
    pub fn meet(&mut self, traits: &str) {
        let told = Told::read(traits).unwrap_or_else(|e| {
            self.notes.push(format!("the world's traits: {e}"));
            Told::default()
        });
        client::who::meet(&told);
        for k in &mut self.kinds {
            let own = told.zones.iter().find(|z| z.0 == k.name).map(|z| &z.1);
            k.hero = own.and_then(|o| Who::named(&o.hero.as_ref()?.name));
            k.steepest = own.and_then(|o| o.steepest);
        }
        self.home = told.home;
    }

    /// The cell where all of them come together.
    pub fn home(&self) -> Option<[i32; 2]> {
        let home = self.home.as_ref()?;
        let is_one = |c: &&[i32; 2]| self.kind(**c).is_some_and(|k| self.kinds[k].name == *home);
        self.allowed.iter().find(is_one).copied()
    }

    pub fn is_allowed(&self, cell: [i32; 2]) -> bool {
        self.allowed.contains(&cell)
    }

    /// Empty shapes, but with everything that isn't solid in them.
    pub fn touch(&self, moves: bool) -> Touch {
        let mut touch = Touch::new();
        for i in 0..self.kinds.len() {
            self.tell(&mut touch, i, moves);
        }
        touch
    }

    /// Of one kind of zone all but what is solid.
    pub fn tell(&self, touch: &mut Touch, kind: usize, moves: bool) {
        let (k, zone) = (&self.kinds[kind], kind as u32);
        if let Some(degrees) = k.steepest {
            touch.put_steepest(zone, degrees);
        }
        if let Some(w) = &k.winds {
            touch.put_winds(zone, w.clone());
        }
        if let Some(w) = &k.water {
            touch.put_water(zone, w.clone());
        }
        if let (true, Some(c)) = (moves, &k.carries) {
            touch.put_carries(zone, c.clone());
        }
        if let (true, Some(l)) = (moves, &k.loose) {
            touch.put_loose(zone, l.clone());
        }
    }

    /// The zones that somebody at a place of a cell may touch: its own first.
    pub fn near(&self, cell: [i32; 2], at: Vec3, to: &mut Vec<Near>) {
        to.clear();
        let mut put = |x: i32, z: i32| {
            let c = [cell[0] + x, cell[1] + z];
            if let Some(k) = self.kind(c).filter(|_| self.is_allowed(c)) {
                to.push(Near {
                    zone: k as u32,
                    at: Vec3::new(x as f32, 0.0, z as f32) * PITCH,
                });
            }
        };
        put(0, 0);
        let side = |v: f32| match v {
            v if v > PITCH * 0.5 - EDGE => 1,
            v if v < EDGE - PITCH * 0.5 => -1,
            _ => 0,
        };
        let (x, z) = (side(at.x), side(at.z));
        if x != 0 {
            put(x, 0);
        }
        if z != 0 {
            put(0, z);
        }
        if x != 0 && z != 0 {
            put(x, z);
        }
    }

    /// The words that answer such an ask, for whoever has the zone files.
    pub fn answer(&self, ask: Ask) -> Option<Vec<u32>> {
        match ask {
            Ask::Tables { zone } => Some(self.kinds[zone as usize].tables.clone()),
            Ask::Page { zone, page } => {
                let kind = &self.kinds[zone as usize];
                let mut to = vec![0; SLOT];
                let solid = Solid::trusted(bytemuck::cast_slice(&kind.tables)).ok()?;
                let pack = kind.packs.get(page as usize)?;
                if kind.raw {
                    bytemuck::cast_slice_mut(&mut to[..])[..pack.len()].copy_from_slice(pack);
                    let words = (&mut to[..]).try_into().ok()?;
                    solid.finish(page as usize, pack.len(), words).ok()?;
                } else {
                    let words = (&mut to[..]).try_into().ok()?;
                    solid.unpack(page as usize, pack, words).ok()?;
                }
                Some(to)
            }
        }
    }

    /// Brings what was asked for.
    fn bring(&self, pages: &mut Pages, asks: &[Ask]) {
        for &ask in asks {
            let (Ask::Tables { zone } | Ask::Page { zone, .. }) = ask;
            if self.kinds[zone as usize].asks {
                let all = self.wants.lock();
                all.unwrap_or_else(|e| e.into_inner()).push(ask);
            } else {
                put(pages, ask, self.answer(ask).as_deref());
            }
        }
    }

    /// All that is solid in a box of `wide` metres to each side of a place, and on a way from there.
    pub fn fetch(&self, pages: &mut Pages, near: &[Near], at: Vec3, way: Vec3, wide: Vec3) {
        let mut asks = [Ask::Tables { zone: 0 }; 16];
        for _ in 0..64 {
            // Each answer may ask for more, and tables come before their pages.
            let mut n = pages.plan_tables(near, at, &mut asks);
            n += pages.plan_way(near, [at, way, wide], &mut asks[n..]);
            if n == 0 {
                return;
            }
            self.bring(pages, &asks[..n]);
        }
    }

    /// The tables of the zones in the cells round `home`, of one kind or of all. Whoever comes near such a zone needs
    /// them, and while a zone has just been opened they are at hand: later all of it would be opened again for them.
    pub fn tables_round(&self, pages: &mut Pages, home: [i32; 2], only: Option<usize>) {
        let mut near: Vec<Near> = Vec::new();
        for &c in &self.allowed {
            let [x, z] = [c[0] - home[0], c[1] - home[1]];
            let Some(kind) = self.kind(c).filter(|_| x.abs() <= 1 && z.abs() <= 1) else {
                continue;
            };
            let at = Vec3::new(x as f32, 0.0, z as f32) * PITCH;
            near.push(Near { zone: kind as u32, at });
        }
        for n in near.iter().filter(|n| only.is_none_or(|k| k as u32 == n.zone)) {
            let mut asks = [Ask::Tables { zone: 0 }; 1];
            let count = pages.plan_tables(&near, n.at, &mut asks);
            self.bring(pages, &asks[..count]);
        }
    }

    pub fn water_of(&self, kind: usize) -> Option<&Water> {
        self.kinds[kind].water.as_ref()
    }
}

/// Small zones made by hand.
#[cfg(test)]
pub mod made {
    use super::*;
    use format::solid::{LAND, SolidPage, write_tables, write_triangles};

    type Tri = [Vec3; 3];

    fn quad([a, b, c, d]: [Vec3; 4]) -> [Tri; 2] {
        [[a, b, c], [a, c, d]]
    }
    /// A floor of 180 m a side.
    pub fn floor() -> Vec<Tri> {
        let p = |x: f32, z: f32| Vec3::new(x * 90.0, 0.0, z * 90.0);
        quad([p(-1., -1.), p(-1., 1.), p(1., 1.), p(1., -1.)]).into()
    }
    /// A box with its front outside.
    pub fn block(min: [f32; 3], max: [f32; 3]) -> Vec<Tri> {
        let ends = [min, max];
        let p = |i: usize| Vec3::new(ends[i & 1][0], ends[i >> 1 & 1][1], ends[i >> 2][2]);
        let quads = [
            [0, 4, 6, 2],
            [1, 3, 7, 5],
            [0, 1, 5, 4],
            [2, 6, 7, 3],
            [0, 2, 3, 1],
            [4, 5, 7, 6],
        ];
        quads.iter().flat_map(|q| quad(q.map(p))).collect()
    }

    /// A world of one cell.
    pub fn world(list: &[Tri]) -> World {
        let all = || list.iter().flatten().copied();
        let page = SolidPage {
            min: all().reduce(Vec3::min).unwrap().to_array(),
            max: all().reduce(Vec3::max).unwrap().to_array(),
            kind: LAND,
            ..Default::default()
        };
        let step = 1.0 / 128.0;
        let (mut points, mut tris) = (vec![], vec![]);
        for t in list {
            tris.push([0, 1, 2].map(|i| (points.len() + i) as u16));
            points.extend(t.map(|p| ((p + 200.0) / step).to_array().map(|v| v.round() as u16)));
        }
        tris.resize(tris.len().next_multiple_of(8), [0; 3]);
        let kinds = vec![2; tris.len()];
        let raw = write_triangles(LAND, [-200.0; 3], step, &points, &tris, &kinds);
        let tables = write_tables(0.05, &[page], &[], &[]);
        let four = tables.as_chunks::<4>().0.iter();
        let tables = four.map(|b| u32::from_le_bytes(*b)).collect();
        let mut world = World::of(vec![Kind::made("made", tables, vec![raw.into()])], vec![0]);
        world.stay([0, 0], 0);
        world.meet("world 1\nhero spirit\nhero smith\nhero elf\nhero cook\nhero fox\nzone made\ntraits 1\nhero smith Smith");
        world
    }

    /// The floor with a pond from x = 5 to 15, 40 m long, and a ditch from side to side at x = 60, both 1.5 m deep, and
    /// a ford before them at x = -20, 0.5 m deep. `own`: a mount of the zone's own.
    pub fn ponds(own: &str) -> World {
        let mut water = "zone made\nwater 1\ncell 1\n".to_string();
        for z in -90..=90 {
            if (-20..=20).contains(&z) {
                water += &format!("row 5 {z} -0.5 1.5*11\n");
            }
            water += &format!("row 58 {z} -0.5 1.5*5\nrow -22 {z} -0.5 0.5*5\n");
        }
        let winds = format!("zone made\nwinds 1\nmount {own} 1 0 0 0\n");
        let mut world = world(&floor());
        let mut notes = Vec::new();
        world.kinds[0].hear([&winds, &water, ""], &mut notes);
        assert!(notes.is_empty(), "{notes:?}");
        world
    }

    /// The floor with a wind 3 m over it along X = 0, from z = -20 to 40, that reaches 4.5 m.
    pub fn windy() -> World {
        let winds = "zone made\nwinds 1\nstream s 4.5 20 8 0 0 0 0 3 -20 0 3 40\n";
        let mut world = world(&floor());
        let mut notes = Vec::new();
        world.kinds[0].hear([winds, "", ""], &mut notes);
        assert!(notes.is_empty(), "{notes:?}");
        world
    }

    /// A wall across the floor at z = 10 with a door of 1.2 m at x = 20, and steps up to a terrace behind it.
    pub fn yard() -> World {
        let mut all = floor();
        all.extend(block([-90.0, -1.0, 9.8], [19.4, 3.0, 10.2]));
        all.extend(block([20.6, -1.0, 9.8], [90.0, 3.0, 10.2]));
        for k in 0..10 {
            let z = 30.0 + k as f32 * 0.3;
            all.extend(block([-5.0, -1.0, z], [5.0, 0.2 * (k + 1) as f32, z + 0.3]));
        }
        all.extend(block([-5.0, -1.0, 33.0], [5.0, 2.0, 45.0]));
        world(&all)
    }

    /// The floor with a lift in its middle, 2 m wide and long: in 40 s it rests 6 s at 10 m, goes down, rests 10 s with
    /// its deck 1 cm under the floor, and goes up again.
    pub fn hoist() -> World {
        let mut world = world(&floor());
        let deck = block([-1.0, -0.3, -1.0], [1.0, 0.0, 1.0]);
        let points: Vec<String> = deck
            .iter()
            .flatten()
            .map(|p| (*p * 100.0).to_array().map(|v| v.to_string()).join(" "))
            .collect();
        let faces: Vec<String> = (0..points.len()).map(|i| i.to_string()).collect();
        let text = format!(
            "carries 1\nmover hoist 40 0 10 0\npoints {}\nfaces metal 1 {}\n",
            points.join(" "),
            faces.join(" ")
        );
        let (high, low) = (10.0, -0.01);
        let keys = [
            (0.0, high),
            (0.15, high),
            (0.4, low),
            (0.65, low),
            (0.9, high),
            (1.0, high),
        ]
        .map(|(time, y)| ClipKey {
            time,
            pos: [0.0, y, 0.0],
            rot: [0.0, 0.0, 0.0, 1.0],
        });
        let mover = Mover {
            parent: -1,
            period: 40.0,
            key_count: keys.len() as u32,
            ..Default::default()
        };
        let mut c = Carries::read(&text).expect("a lift");
        let mut notes = c.tie(&[mover], &keys);
        world.kinds[0].spots.lifts = lifts("made", &c, &mut notes);
        world.kinds[0].carries = Some(c);
        assert!(notes.is_empty(), "{notes:?}");
        world
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_text_of_many_zones_falls_into_its_parts() {
        let text = "zone a\nwinds 1\nladder l 1 0 2 1 5 2 0 1 0.3\nzone b\nwinds 1\nblast x 1 2 3 4 5 6 7 8";
        let mut spots = Spots::default();
        read_winds(part(text, "a").unwrap(), &mut spots);
        assert_eq!(spots.ladders.len(), 1);
        assert_eq!(spots.ladders[0].out, Vec3::Z);
        assert!(spots.shun.is_empty());
        read_winds(part(text, "b").unwrap(), &mut spots);
        assert_eq!(spots.shun.len(), 1);
        assert!(part(text, "c").is_none());
    }

    #[test]
    fn a_wind_takes_who_stands_only_at_its_mouth_and_only_its_way() {
        let mut spots = Spots::default();
        let text = "winds 1\nstream s 4.5 20 8 0 0 0 0 3 0 20 3 0 60 3 0";
        read_winds(text, &mut spots);
        let blows = |x, z, way| spots.blows(Vec3::new(x, 0.0, z), way);
        assert_eq!(blows(6.0, 0.0, Vec3::X), Some(Vec3::new(60.0, 3.0, 0.0)));
        // Across it, against it, beside it, before it is strong, and farther on.
        assert!(blows(6.0, 0.0, Vec3::Z).is_none() && blows(6.0, 0.0, Vec3::NEG_X).is_none());
        assert!(blows(6.0, 4.0, Vec3::X).is_none() && blows(0.0, 0.0, Vec3::X).is_none());
        assert!(blows(14.0, 0.0, Vec3::X).is_none() && blows(40.0, 0.0, Vec3::X).is_none());
        // Who has no ground is taken all along.
        let takes = |x, z| {
            let at = Vec3::new(x, 0.0, z);
            // The squares leave out nothing that all of them would say.
            let all = spots.streams.iter().any(|s| s.takes(at));
            assert_eq!(spots.is_blown(at), all, "{at}");
            all
        };
        assert!(takes(0.0, 0.0) && takes(40.0, 3.0) && !takes(40.0, 4.5) && !takes(65.0, 0.0));
    }

    #[test]
    fn people_meet_where_the_world_says_whatever_the_zone_is_called() {
        let kinds = ["b", "a"].map(Kind::empty).into();
        let mut world = World::of(kinds, [0, 0, 0, 0, 1, 0, 0, 0, 0].into());
        world.stay([0, 0], 1);
        assert_eq!(world.home(), None);
        // As `made::world` has them, since all tests share the list.
        world.meet("world 1\nhome a\nhero spirit\nhero smith\nhero elf\nhero cook\nhero fox\nzone b\ntraits 1\nhero elf Elf");
        assert_eq!(world.home(), Some([0, 0]));
        assert_eq!(world.kinds[0].hero.map(Who::name), Some("elf"));
        assert_eq!(world.kinds[1].hero, None);
    }

    #[test]
    fn the_tables_of_all_zones_round_home_are_asked_for_once() {
        let mut kinds: Vec<Kind> = (0..25).map(|k| Kind::empty(&k.to_string())).collect();
        kinds.iter_mut().for_each(|k| k.asks = true);
        let mut world = World::of(kinds, (0..25).collect());
        world.stay([0, 0], 1);
        let mut pages = Pages::new();
        let asked = |w: Wants| w.iter().filter(|a| matches!(a, Ask::Tables { .. })).count();
        world.tables_round(&mut pages, [0, 0], Some(12));
        assert_eq!(asked(world.wants()), 1);
        world.tables_round(&mut pages, [0, 0], None);
        assert_eq!(asked(world.wants()), 8);
        world.tables_round(&mut pages, [0, 0], None);
        assert_eq!(asked(world.wants()), 0);
    }

    #[test]
    fn bots_stay_where_the_physics_has_room_for_all_kinds() {
        let kinds = (0..25).map(|k| Kind::empty(&k.to_string())).collect();
        let mut world = World::of(kinds, (0..25).collect());
        world.stay([0, 0], 2);
        assert_eq!(world.allowed.len(), ZONES);
        assert_eq!(world.allowed[0], [0, 0]);
        assert!(world.is_allowed([1, 1]) && !world.is_allowed([2, 2]));
        assert_eq!(world.kind([-2, -2]), Some(0));
        assert_eq!(world.kind([3, 0]), None);
        let mut near = Vec::new();
        world.near([0, 0], Vec3::ZERO, &mut near);
        assert_eq!(near.len(), 1);
        world.near([0, 0], Vec3::new(270.0, 0.0, -270.0), &mut near);
        assert_eq!(near.len(), 4);
    }
}
