//! Crates and barrels that people push, the same for everybody. The server moves them by the code that the pages have
//! too (`Tumble`, with Rapier), on the solid shapes of the same zone files, and each cell has its own.
//!
//! Only what somebody comes close to is a body. A crate that lies still is a place in a list, and nobody works on it or
//! tells of it.

use format::solid::{SLOT, Solid};
use format::zone::{SOLIDS, Unpacker, ZoneFile};
use format::{
    worldfile::{WORLD_MAJOR, WorldFront},
    zone::ZONE_MAJOR,
};
use net::{Lies, MOST_THINGS, PITCH, Thing, Things};
use std::collections::HashMap;
use std::path::Path;
use touch::{Ask, Carries, Lie, Loose, Near, Pages, Pusher, Strewn, Touch, Tumble, Water, Winds};

use crate::check::Reach;

/// Metres from a thing within which somebody may push it.
const REACH: f32 = 2.5;
/// A thing goes home when for so long nobody was so near to it.
const FORGETS_MS: u32 = 5 * 60_000;
const NEAR: f32 = 120.0;
/// How often that is looked at.
const LOOKS_MS: u32 = 1000;
/// So long a cell in which all has gone home is kept, until everybody has heard of it.
const TELLS_MS: u32 = 10_000;
/// Cells in which something isn't at home. With more, the one that nobody is in for the longest is tidied up.
const MOST_YARDS: usize = 512;
/// Steps of Rapier in a tick.
const STEPS: u32 = 3;
const _: () = assert!((Tumble::STEP * STEPS as f32 * 1000.0 - net::TICK_MS as f32).abs() < 0.01);
/// Metres round a body, and below it, in which its ground is fetched before it moves.
const GROUND: [f32; 2] = [2.0, 4.0];
const NONE: u16 = u16::MAX;

/// A kind of zone that has loose things.
struct Kind {
    zone: u32,
    solid: Solids,
}

/// Where the solid shapes of a zone come from.
enum Solids {
    /// They are in `pages` for good.
    There,
    /// The tables, and each page as the file has it.
    Kept(Vec<u32>, Vec<Box<[u8]>>),
    /// Somebody else has them: see `Yards::wants`.
    Asked,
}

/// The world, as far as crates need it.
pub struct Yards {
    pages: Pages,
    kinds: Vec<Kind>,
    /// For each cell the place in `kinds`, or `NONE`.
    cells: Vec<u16>,
    half: i32,
    yards: HashMap<[i32; 2], Yard>,
    /// Goes up with every step of every yard.
    clock: u32,
    looked: u32,
    pub stats: Stats,
    /// Seconds on some clock, for `stats` only. A page has none here, and `std`'s would end it.
    watch: fn() -> f64,
    /// Solid shapes that whoever has them should bring: `Yards::put`. Only for zones of `Yards::add`.
    pub wants: Vec<Ask>,
    /// The zones whose things nobody can push, and why, in words.
    pub left_out: Vec<String>,
    /// Where somebody can be in this world.
    pub reach: Reach,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Stats {
    /// Cells in which something isn't at home, steps of a cell, and bodies that moved in them.
    pub yards: u32,
    pub steps: u64,
    pub moved: u64,
    /// Seconds that all of that took, and the longest step.
    pub work: f64,
    pub longest: f64,
    pub bytes_out: u64,
    /// Yards that couldn't move on, since a page of the ground isn't there.
    pub held: u64,
}

struct Yard {
    kind: usize,
    strewn: Strewn,
    /// As long as something moves or somebody is near.
    tumble: Option<Box<Tumble>>,
    /// When somebody was last near each thing.
    seen: Vec<(usize, u32)>,
    /// `Yards::clock` when something last went home.
    anew: u32,
    /// When that was in milliseconds: `Yards::clock` stands still while nothing moves anywhere.
    went: Option<u32>,
    /// Who pushes in this tick, and for whom that counts.
    who: Vec<(u16, Walks)>,
}

/// Somebody on foot or riding in this tick.
#[derive(Clone, Copy, Debug, Default)]
pub struct Walks {
    pub cell: [i32; 2],
    /// Where the feet were at the end of the last tick, and are now.
    pub from: [f32; 3],
    pub to: [f32; 3],
    /// The way they mean to go.
    pub goes: [f32; 2],
    pub rides: bool,
    /// The deck that carries them, and where the feet were and are on it, by its own metres. What this world has of
    /// it says where they are, and not what they saw a moment ago.
    pub deck: Option<(u16, [f32; 3], [f32; 3])>,
}

/// What somebody knows of the things of one cell: all until this `Yards::clock`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Knows {
    pub cell: [i32; 2],
    pub until: u32,
}
/// Of so many cells at once somebody hears: the nearest that have loose things.
pub const CELLS: usize = 4;

/// Sees to it that a place in `knows` is there for each of these cells. What is known of a cell keeps its place, however
/// near the others come, and what is of none of them is forgotten: it is told anew when it comes near again.
pub fn keep(knows: &mut [Option<Knows>; CELLS], cells: &[Option<[i32; 2]>; CELLS]) {
    for k in knows {
        if k.is_some_and(|k| !cells.contains(&Some(k.cell))) {
            *k = None;
        }
    }
}

/// What is known of a cell, or a free place for it, after `keep`.
pub fn place_of(knows: &mut [Option<Knows>; CELLS], cell: [i32; 2]) -> Option<&mut Option<Knows>> {
    let its = knows.iter().position(|k| k.is_some_and(|k| k.cell == cell));
    let i = its.or_else(|| knows.iter().position(Option::is_none))?;
    Some(&mut knows[i])
}

impl Yards {
    /// From the folder with the zone files. What went wrong is told in words.
    pub fn open(data: &Path, world: &str) -> Result<Yards, String> {
        let read =
            |name: String| std::fs::read(data.join(&name)).map_err(|e| format!("{name}: {e}"));
        let text = |ending: &str| {
            read(format!("{world}.{ending}")).map(|b| String::from_utf8_lossy(&b).into_owned())
        };
        let file = read(format!("{world}.wsworld"))?;
        let (names, cells) = plan(&file).map_err(|e| format!("{world}.wsworld: {e}"))?;
        let winds = text("winds")?;
        // An old world file doesn't say how high its zones are. In such a world the usual heights hold.
        let reach = match front(&file) {
            Ok(front) => reach(&front, &Winds::read_all(&winds)?),
            Err(_) => Reach::default(),
        };
        let named = |name: &str| {
            names
                .iter()
                .position(|n| format::world::zone_name(n) == name)
        };
        let (mut pages, mut kinds, mut place) = (
            Touch::new().into_pages(),
            Vec::new(),
            vec![NONE; names.len()],
        );
        let mut left_out = Vec::new();
        // An old world has none.
        let mut carries = match text("carries") {
            Ok(t) => Carries::read_all(&t).map_err(|e| format!("{world}.carries: {e}"))?,
            Err(_) => Vec::new(),
        };
        for (name, loose) in Loose::read_all(&winds)?
            .into_iter()
            .filter(|l| !l.1.is_empty())
        {
            let Some(zone) = named(&name) else { continue };
            // The others go on: one zone more must not take the crates of all. `limits.ts` refuses such a zone.
            if loose.len() > MOST_THINGS {
                let many = loose.len();
                left_out.push(format!("{name}: nobody can push its loose things: it has {many}, and {MOST_THINGS} is the most"));
                continue;
            }
            let mut decks = carries.iter_mut().filter(|c| c.0 == name).map(|c| &mut c.1);
            let decks = decks.next();
            let solid = solids(&read(format!("{name}.wshard"))?, decks)
                .map_err(|e| format!("{name}: {e}"))?;
            pages.put_loose(zone as u32, loose);
            if let Some(at) = carries.iter().position(|c| c.0 == name) {
                pages.put_carries(zone as u32, carries.swap_remove(at).1);
            }
            place[zone] = kinds.len() as u16;
            kinds.push(Kind {
                zone: zone as u32,
                solid,
            });
        }
        for (name, water) in text("water")
            .and_then(|t| Water::read_all(&t))
            .unwrap_or_default()
        {
            if let Some(zone) = named(&name) {
                pages.put_water(zone as u32, water);
            }
        }
        let cells = cells
            .iter()
            .map(|c| place.get(*c as usize).copied().unwrap_or(NONE))
            .collect();
        let mut all = Self::of(pages, kinds, cells);
        all.watch = seconds_here;
        all.left_out = left_out;
        all.reach = reach;
        Ok(all)
    }

    /// A world without files, of `side` times `side` cells. Its zones come by `add`. It keeps at most so many pages.
    pub fn without_files(side: usize, pages: usize) -> Yards {
        let mut touch = Touch::new();
        touch.at_most(pages);
        Self::of(touch.into_pages(), Vec::new(), vec![NONE; side * side])
    }

    /// One more kind of zone for a world without files. `cells`: the kind of each, as in the world file. `carries` has
    /// its movers already. False if it has nothing loose, or there are too many.
    pub fn add(
        &mut self,
        zone: u32,
        cells: &[u32],
        loose: Loose,
        carries: Option<Carries>,
        water: Option<Water>,
    ) -> bool {
        let fits = !loose.is_empty() && loose.len() <= MOST_THINGS;
        if !fits || cells.len() != self.cells.len() || self.kinds.iter().any(|k| k.zone == zone) {
            return false;
        }
        self.pages.put_loose(zone, loose);
        if let Some(c) = carries {
            self.pages.put_carries(zone, c);
        }
        if let Some(w) = water {
            self.pages.put_water(zone, w);
        }
        for (to, _) in self.cells.iter_mut().zip(cells).filter(|c| *c.1 == zone) {
            *to = self.kinds.len() as u16;
        }
        self.kinds.push(Kind {
            zone,
            solid: Solids::Asked,
        });
        true
    }

    /// The answer to one of `wants`, as the zone file has it unpacked. None: it can't be had.
    pub fn put(&mut self, ask: Ask, words: Option<&[u32]>) {
        match ask {
            Ask::Tables { zone } => {
                let bytes = bytemuck::cast_slice(words.unwrap_or_default());
                self.pages.put_tables(zone, bytes);
            }
            Ask::Page { zone, page } => self.pages.put_page(zone, page, words),
        }
    }

    fn of(pages: Pages, kinds: Vec<Kind>, cells: Vec<u16>) -> Yards {
        let side = (cells.len() as f64).sqrt() as i32;
        Yards {
            pages,
            kinds,
            cells,
            half: side / 2,
            yards: HashMap::with_capacity(MOST_YARDS + 1),
            clock: 1,
            looked: 0,
            stats: Stats::default(),
            watch: || 0.0,
            wants: Vec::new(),
            left_out: Vec::new(),
            reach: Reach::default(),
        }
    }

    /// A world whose every cell is the same zone, which is in `touch` already, for tests.
    pub fn made(touch: Touch, zone: u32, side: usize) -> Yards {
        Self::made_of(touch, &[zone], vec![0; side * side])
    }

    /// The same with several zones: `cells` has the place in `zones` of each.
    pub fn made_of(touch: Touch, zones: &[u32], cells: Vec<u16>) -> Yards {
        let kind = |&zone: &u32| Kind { zone, solid: Solids::There };
        Self::of(touch.into_pages(), zones.iter().map(kind).collect(), cells)
    }

    /// Where all loose things of the world stand at first, in one cell of each kind, for trials.
    pub fn homes(&self) -> Vec<([i32; 2], [f32; 3])> {
        let side = 2 * self.half + 1;
        let one = |k: usize| {
            let i = self.cells.iter().position(|c| usize::from(*c) == k)? as i32;
            let loose = self.pages.loose(self.kinds[k].zone)?;
            let cell = [i % side - self.half, i / side - self.half];
            Some((0..loose.len()).map(move |i| (cell, loose.place(i).to_array())))
        };
        (0..self.kinds.len()).filter_map(one).flatten().collect()
    }

    fn kind(&self, cell: [i32; 2]) -> Option<usize> {
        let side = 2 * self.half + 1;
        let [x, z] = cell.map(|c| c + self.half);
        let inside = (0..side).contains(&x) && (0..side).contains(&z);
        let k = *self.cells.get(inside.then_some((z * side + x) as usize)?)?;
        (k != NONE).then_some(k.into())
    }

    /// One tick. `all`: everybody who walks or rides, by their number.
    pub fn go(&mut self, now: u32, all: impl Iterator<Item = (u16, Walks)> + Clone) {
        self.yards.values_mut().for_each(|y| y.who.clear());
        self.pages.set_time(seconds(now));
        for (i, mut w) in all.clone() {
            let Some(kind) = self.kind(w.cell) else {
                continue;
            };
            let zone = self.kinds[kind].zone;
            let place = |on: Option<u16>, at: [f32; 3]| {
                let lie = Lie {
                    on,
                    at: at.into(),
                    turn: Default::default(),
                };
                self.pages.lies(zone, &lie).map(|(at, _)| at)
            };
            if let Some((n, _, to)) = w.deck {
                match place(Some(n), to) {
                    Some(at) => w.to = at.to_array(),
                    None => w.deck = None,
                }
            }
            if !self.is_close(kind, &w) {
                continue;
            }
            let yard = self.yards.entry(w.cell).or_insert_with(|| Yard {
                kind,
                strewn: Strewn::default(),
                tumble: None,
                seen: Vec::new(),
                anew: 0,
                went: None,
                who: Vec::new(),
            });
            yard.who.push((i, w));
        }
        let began = (self.watch)();
        for yard in self.yards.values_mut() {
            if yard.who.is_empty() && yard.tumble.is_none() {
                continue;
            }
            let at = (self.watch)();
            yard.go(
                &mut self.pages,
                &self.kinds,
                &mut self.clock,
                now,
                &mut self.stats,
                &mut self.wants,
            );
            self.stats.longest = self.stats.longest.max((self.watch)() - at);
        }
        self.stats.work += (self.watch)() - began;
        if now.wrapping_sub(self.looked) >= LOOKS_MS {
            self.looked = now;
            self.tidy(now, all);
        }
        self.stats.yards = self.yards.len() as u32;
    }

    /// Whether they are near a thing, wherever that is now.
    fn is_close(&self, kind: usize, w: &Walks) -> bool {
        let near = |at: [f32; 3]| (0..3).all(|i| (at[i] - w.to[i]).abs() < REACH + 0.5);
        let zone = self.kinds[kind].zone;
        let Some(loose) = self.pages.loose(zone) else {
            return false;
        };
        let mut away = self
            .yards
            .get(&w.cell)
            .into_iter()
            .flat_map(|y| y.strewn.each());
        (0..loose.len()).any(|i| near(loose.place(i).to_array()))
            || away.any(|(_, lie, _)| {
                let place = lie.and_then(|l| self.pages.lies(zone, &l));
                place.is_some_and(|(at, _)| near(at.to_array()))
            })
    }

    /// Things that nobody was near for long go home, and cells in which all is at home are forgotten.
    fn tidy(&mut self, now: u32, all: impl Iterator<Item = (u16, Walks)> + Clone) {
        for (cell, yard) in &mut self.yards {
            let mut old = Vec::new();
            let zone = self.kinds[yard.kind].zone;
            for (thing, lie, _) in yard.strewn.each() {
                let place = lie.and_then(|l| self.pages.lies(zone, &l));
                let is_near = place.is_some_and(|(at, _)| {
                    all.clone()
                        .any(|(_, w)| far(*cell, at.to_array(), &w) < NEAR)
                });
                match yard.seen.iter_mut().find(|s| s.0 == thing) {
                    Some(s) if is_near => s.1 = now,
                    Some(s) if now.wrapping_sub(s.1) > FORGETS_MS => old.push(thing),
                    Some(_) => {}
                    None => yard.seen.push((thing, now)),
                }
            }
            if !old.is_empty() {
                self.clock += 1;
                yard.send_home(&mut self.pages, zone, &old, [self.clock, now]);
            }
        }
        if self.yards.len() > MOST_YARDS {
            let quiet = self.yards.iter().filter(|y| y.1.tumble.is_none());
            let last = |y: &Yard| {
                y.seen
                    .iter()
                    .map(|s| now.wrapping_sub(s.1))
                    .min()
                    .unwrap_or(u32::MAX)
            };
            if let Some(cell) = quiet.max_by_key(|y| last(y.1)).map(|y| *y.0) {
                self.yards.remove(&cell);
            }
        }
        let is_told = |y: &Yard| y.went.is_none_or(|t| now.wrapping_sub(t) >= TELLS_MS);
        self.yards
            .retain(|_, y| !y.strewn.is_empty() || y.tumble.is_some() || !is_told(y));
    }

    /// The cells whose things somebody hears of, the nearest first, within what a page has solid. Of each kind only the
    /// nearest: a page shows the same in all cells of a kind.
    pub fn around(&self, cell: [i32; 2], at: [f32; 3]) -> [Option<[i32; 2]>; CELLS] {
        let mut best = [None::<(f32, usize, [i32; 2])>; 9];
        let mut count = 0;
        for (dx, dz) in (-1..=1).flat_map(|x| (-1..=1).map(move |z| (x, z))) {
            let c = [cell[0] + dx, cell[1] + dz];
            let Some(kind) = self.kind(c) else { continue };
            let far = (dx as f32 * PITCH - at[0]).hypot(dz as f32 * PITCH - at[2]);
            match best[..count].iter_mut().flatten().find(|b| b.1 == kind) {
                Some(b) if far < b.0 => *b = (far, kind, c),
                Some(_) => {}
                None => {
                    best[count] = Some((far, kind, c));
                    count += 1;
                }
            }
        }
        best[..count].sort_by(|a, b| {
            let far = |b: &Option<(f32, usize, [i32; 2])>| b.map_or(f32::INFINITY, |b| b.0);
            far(a).total_cmp(&far(b))
        });
        std::array::from_fn(|i| best[i].map(|b| b.2))
    }

    /// What `who` has to hear about a cell, if anything, into `to`. `yours`: their own clock at their last place.
    pub fn tell(
        &mut self,
        who: u16,
        knows: &mut Option<Knows>,
        cell: [i32; 2],
        [now, yours]: [u32; 2],
        to: &mut [u8],
    ) -> Option<usize> {
        let until = knows.filter(|k| k.cell == cell).map(|k| k.until);
        let yard = self.yards.get(&cell);
        let is_all = until.is_none_or(|u| yard.is_some_and(|y| y.anew > u));
        let since = if is_all { 0 } else { until.unwrap_or(0) };
        let new = yard
            .into_iter()
            .flat_map(|y| y.strewn.each())
            .filter(move |t| t.2 > since);
        let list = new.filter_map(|(thing, lie, _)| {
            let lie = lie?;
            let lies = Lies {
                on: lie.on.map(|n| n as u8),
                at: lie.at.to_array(),
                turn: lie.turn.to_array(),
            };
            Some(Thing {
                number: thing as u16,
                lies,
            })
        });
        let pushes = yard.is_some_and(|y| y.who.iter().any(|w| w.0 == who));
        if !is_all && !pushes && list.clone().next().is_none() {
            *knows = Some(Knows {
                cell,
                until: self.clock,
            });
            return None;
        }
        let len = Things::write(
            to,
            cell,
            now,
            pushes.then_some(yours),
            is_all,
            list.take(MOST_THINGS),
        );
        *knows = Some(Knows {
            cell,
            until: self.clock,
        });
        self.stats.bytes_out += len as u64;
        Some(len)
    }
}

/// Seconds since this was first asked.
fn seconds_here() -> f64 {
    static START: std::sync::OnceLock<std::time::Instant> = std::sync::OnceLock::new();
    let start = START.get_or_init(std::time::Instant::now);
    start.elapsed().as_secs_f64()
}

/// The world's time: everybody's lifts go by it.
fn seconds(now: u32) -> f64 {
    f64::from(now) / 1000.0
}

/// Metres from somebody to a place in a cell.
fn far(cell: [i32; 2], at: [f32; 3], w: &Walks) -> f32 {
    let x = at[0] - w.to[0] + (cell[0] - w.cell[0]) as f32 * PITCH;
    let z = at[2] - w.to[2] + (cell[1] - w.cell[1]) as f32 * PITCH;
    (x * x + (at[1] - w.to[1]).powi(2) + z * z).sqrt()
}

impl Yard {
    fn go(
        &mut self,
        pages: &mut Pages,
        kinds: &[Kind],
        clock: &mut u32,
        now: u32,
        stats: &mut Stats,
        wants: &mut Vec<Ask>,
    ) {
        let kind = &kinds[self.kind];
        let near = [Near {
            zone: kind.zone,
            at: Default::default(),
        }];
        self.strewn.swap(pages);
        let tumble = self
            .tumble
            .get_or_insert_with(|| Box::new(Tumble::for_all()));
        tumble.go_on_from(*clock);
        let mut who = [Pusher::default(); 32];
        for step in 1..=STEPS {
            let part = step as f32 / STEPS as f32;
            let left = f64::from((STEPS - step) as f32 * Tumble::STEP);
            pages.set_time(seconds(now) - left);
            let mut count = 0;
            for (to, (_, w)) in who.iter_mut().zip(&self.who) {
                let between = |a: [f32; 3], b: [f32; 3]| -> [f32; 3] {
                    std::array::from_fn(|i| a[i] + (b[i] - a[i]) * part)
                };
                let on_deck = w.deck.and_then(|(n, from, to)| {
                    let (at, turn) = (between(from, to).into(), Default::default());
                    let on = Some(n);
                    pages.lies(kind.zone, &Lie { on, at, turn })
                });
                let feet = on_deck.map_or_else(|| between(w.from, w.to).into(), |(at, _)| at);
                *to = Pusher::of(feet, [w.goes[0], 0.0, w.goes[1]].into(), w.rides);
                count += 1;
            }
            // Before anything moves, all that it may touch is fetched.
            for at in who[..count].iter().map(|w| w.feet).chain(tumble.moving()) {
                kind.fetch(pages, &near, at, wants);
            }
            // It gathers the ground of a few bodies at a time, to keep a page's frames short. If more wake at once
            // here, the step is tried again until all have theirs, or one's isn't there.
            loop {
                let before = tumble.clock();
                tumble.step(pages, &near, &who[..count], None, Tumble::STEP);
                debug_assert!(tumble.clock() == before + 1);
                if !tumble.waits() || tumble.gathered() == 0 {
                    break;
                }
            }
            stats.steps += 1;
            stats.moved += tumble.counts()[1] as u64;
            stats.held += u64::from(tumble.waits());
        }
        *clock = tumble.clock();
        // Nobody here draws.
        tumble.shown();
        if tumble.fell() {
            (self.anew, self.went) = (*clock, Some(now));
        }
        if self.who.is_empty() && tumble.counts()[1] == 0 {
            self.tumble = None;
        }
        self.strewn.swap(pages);
        let strewn = &self.strewn;
        self.seen.retain(|s| strewn.each().any(|t| t.0 == s.0));
        for (thing, ..) in strewn.each() {
            if !self.seen.iter().any(|s| s.0 == thing) {
                self.seen.push((thing, now));
            }
        }
        // What only stood near somebody and never moved isn't worth a place in the list.
        if self.tumble.is_none() {
            self.strewn.forget_homes();
        }
    }

    fn send_home(
        &mut self,
        pages: &mut Pages,
        zone: u32,
        things: &[usize],
        [clock, now]: [u32; 2],
    ) {
        self.strewn.swap(pages);
        let mut none = Tumble::for_all();
        let tumble = self.tumble.as_deref_mut().unwrap_or(&mut none);
        for &thing in things {
            tumble.home(pages, zone, thing);
        }
        self.strewn.swap(pages);
        self.seen.retain(|s| !things.contains(&s.0));
        (self.anew, self.went) = (clock, Some(now));
    }
}

impl Kind {
    /// Sees to it that what is solid round a place is there, or asks for it.
    fn fetch(
        &self,
        pages: &mut Pages,
        near: &[Near; 1],
        at: impl Into<[f32; 3]>,
        wants: &mut Vec<Ask>,
    ) {
        if matches!(self.solid, Solids::There) {
            return;
        }
        let at = at.into().into();
        let mut asks = [Ask::Tables { zone: 0 }; 8];
        // Each answer may ask for more; a page that can't be had would be asked for again and again.
        for _ in 0..16 {
            // `plan_here` asks for pages only, and for none before the tables are there.
            let mut n = pages.plan_tables(near, at, &mut asks);
            n += pages.plan_here(near, at, GROUND[0], GROUND[1], &mut asks[n..]);
            if n == 0 {
                return;
            }
            let Solids::Kept(tables, packs) = &self.solid else {
                wants.extend(&asks[..n]);
                return;
            };
            for ask in &asks[..n] {
                match *ask {
                    Ask::Tables { zone } => pages.put_tables(zone, bytemuck::cast_slice(tables)),
                    Ask::Page { zone, page } => {
                        let mut to = Box::new([0; SLOT]);
                        let solid = Solid::trusted(bytemuck::cast_slice(tables));
                        let made = solid
                            .ok()
                            .zip(packs.get(page as usize))
                            .and_then(|(s, p)| s.unpack(page as usize, p, &mut to).ok());
                        pages.put_page(zone, page, made.map(|()| &to[..]));
                    }
                }
            }
        }
    }
}

/// The names of a world's kinds and which one each cell has, from a world file, new or old.
pub fn plan(file: &[u8]) -> Result<(Vec<String>, Vec<u32>), format::Error> {
    use format::world::{opened, plan_of};
    match plan_of(opened(file)?) {
        Err(format::Error::Version { major, .. }) if major == WORLD_MAJOR => {
            let front = front(file)?;
            Ok((front.names, front.cells.iter().map(|c| c.shard).collect()))
        }
        plan => plan,
    }
}

/// A new world file without its pieces.
fn front(file: &[u8]) -> Result<WorldFront, format::Error> {
    let mut bytes = Vec::new();
    let all = std::io::Read::read_to_end(&mut format::world::opened(file)?, &mut bytes);
    all.map_err(|_| format::Error::Bad("packing"))?;
    let words = aligned(&bytes);
    WorldFront::read(&bytemuck::cast_slice::<_, u8>(&words)[..bytes.len()])
}

/// Where somebody can be: as wide as the world is, and as high as the highest of its zones is or lets ships fly.
fn reach(world: &WorldFront, winds: &[(String, Winds)]) -> Reach {
    let zones = world.kinds.iter().map(|k| k.bounds_max[1]);
    let air = winds.iter().filter_map(|w| Some(w.1.air()?[1]));
    Reach::of(world.head.side as i32 / 2, zones.chain(air).fold(0.0, f32::max))
}

fn aligned(bytes: &[u8]) -> Vec<u128> {
    let mut words = vec![0u128; bytes.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<_, u8>(&mut words)[..bytes.len()].copy_from_slice(bytes);
    words
}

/// The tables of what is solid in a zone file, new or old, and its pages. Its movers say how `decks` go.
fn solids(bytes: &[u8], decks: Option<&mut Carries>) -> Result<Solids, String> {
    let words = aligned(bytes);
    let bytes = &bytemuck::cast_slice::<_, u8>(&words)[..bytes.len()];
    let words = |b: &[u8]| {
        b.as_chunks::<4>()
            .0
            .iter()
            .map(|w| u32::from_le_bytes(*w))
            .collect()
    };
    let none = || "nothing is solid in it".to_string();
    let tie = |movers: &[format::Mover], keys: &[format::ClipKey]| {
        let lost = decks.map(|d| d.tie(movers, keys)).unwrap_or_default();
        if !lost.is_empty() {
            eprintln!("no mover for {}", lost.join(", "));
        }
    };
    if bytes.get(8..10) == Some(&ZONE_MAJOR.to_le_bytes()) {
        let z = ZoneFile::read(bytes).map_err(|e| e.to_string())?;
        let solid = z.solid().map_err(|e| e.to_string())?.ok_or_else(none)?;
        let things = z.things().map_err(|e| e.to_string())?;
        tie(things.movers, things.clip_keys);
        let mut u = Unpacker::default();
        let packs = (0..solid.pages.len())
            .map(|i| Ok(z.pack(SOLIDS, i, &mut u).map_err(|e| e.to_string())?.into()));
        let packs = packs.collect::<Result<_, String>>()?;
        let tables = words(z.solid_bytes().map_err(|e| e.to_string())?);
        return Ok(Solids::Kept(tables, packs));
    }
    let shard = format::Shard::parse(bytes).map_err(|e| e.to_string())?;
    let solid = Solid::parse(shard.solid, shard.solid_pages.len() as u64).map_err(|_| none())?;
    tie(shard.movers, shard.clip_keys);
    let pack = |p: &format::solid::SolidPage| {
        shard.solid_pages[p.offset as usize..][..p.stored as usize].into()
    };
    let packs = solid.pages.iter().map(pack).collect();
    Ok(Solids::Kept(words(shard.solid), packs))
}

#[cfg(test)]
mod tests {
    use super::*;
    use format::solid::{LAND, SolidPage, write_tables};

    #[test]
    fn a_zone_s_tables_are_fetched_before_its_pages() {
        let page = SolidPage {
            min: [-9.0; 3],
            max: [9.0; 3],
            kind: LAND,
            ..Default::default()
        };
        let tables = write_tables(0.05, &[page], &[], &[]);
        let tables: Vec<u32> = tables
            .as_chunks::<4>()
            .0
            .iter()
            .map(|b| u32::from_le_bytes(*b))
            .collect();
        // The page itself is broken, which must not keep it asking for ever.
        let kind = Kind {
            zone: 3,
            solid: Solids::Kept(tables, vec![[7; 9].into()]),
        };
        let (mut pages, near) = (
            Touch::new().into_pages(),
            [Near {
                zone: 3,
                at: Default::default(),
            }],
        );
        assert_eq!(pages.has_shapes(3), None);
        let mut wants = Vec::new();
        kind.fetch(&mut pages, &near, [0.0; 3], &mut wants);
        assert!(pages.has_shapes(3).is_some() && wants.is_empty());
    }

    #[test]
    fn a_world_is_as_high_as_its_highest_zone_or_its_highest_ship() {
        let of = |top: f32, winds: &str| {
            let kind = format::worldfile::Kind { bounds_max: [281.0, top, 281.0], ..bytemuck::Zeroable::zeroed() };
            let mut world = WorldFront::default();
            world.kinds = vec![bytemuck::Zeroable::zeroed(), kind];
            world.head.side = 19;
            reach(&world, &[(String::new(), Winds::read(winds).expect("winds"))])
        };
        let none = "winds 1\n";
        assert_eq!(of(252.0, none), Reach::default());
        assert_eq!(of(420.0, none), Reach::of(9, 420.0));
        assert_eq!(of(252.0, "winds 1\nair here -224 500\n"), Reach::of(9, 500.0));
    }

    /// Six kinds in 3 x 3 cells, the same in two that lie side by side.
    fn six() -> Yards {
        Yards::made_of(Touch::new(), &[10, 11, 12, 13, 14, 15], vec![0, 1, 2, 3, 4, 4, NONE, 5, NONE])
    }

    #[test]
    fn somebody_hears_of_the_nearest_whatever_number_its_kind_has() {
        let yards = six();
        // In the middle, a little towards +x and +z: the kinds 4 and 5 are the last ones of the list.
        let near = yards.around([0, 0], [60.0, 0.0, 90.0]);
        assert_eq!(near, [Some([0, 0]), Some([0, 1]), Some([-1, 0]), Some([0, -1])]);
        // Of two cells of one kind the nearer, and never both.
        let at = |x: f32| yards.around([0, 0], [x, 0.0, 0.0])[0];
        assert_eq!([at(PITCH * 0.49), at(PITCH * 0.51)], [Some([0, 0]), Some([1, 0])]);
        assert_eq!(yards.around([5, 5], [0.0; 3]), [None; CELLS]);
    }

    #[test]
    fn what_is_known_of_a_cell_stays_when_another_comes_nearer() {
        let of = |cell, until| Some(Knows { cell, until });
        let mut knows = [of([0, 0], 7), of([1, 0], 8), None, of([0, 1], 9)];
        keep(&mut knows, &[Some([0, 1]), Some([2, 0]), Some([0, 0]), None]);
        assert_eq!(knows, [of([0, 0], 7), None, None, of([0, 1], 9)]);
        assert_eq!(place_of(&mut knows, [0, 1]).copied(), Some(of([0, 1], 9)));
        *place_of(&mut knows, [2, 0]).unwrap() = of([2, 0], 1);
        assert_eq!(knows, [of([0, 0], 7), of([2, 0], 1), None, of([0, 1], 9)]);
    }

    /// `WORLD_DATA=<folder with the zone files> cargo test -p server real_files -- --ignored --nocapture`
    #[test]
    #[ignore = "it needs the zone files"]
    fn everything_loose_in_the_real_files_can_be_pushed() {
        let data = std::env::var("WORLD_DATA").expect("WORLD_DATA");
        let mut yards = Yards::open(data.as_ref(), "world").unwrap();
        let (mut now, homes, mut still) = (0, yards.homes(), 0);
        for &(cell, at) in &homes {
            let before = yards.stats.moved;
            for t in 0..40 {
                now += net::TICK_MS;
                let x = |t: i32| [at[0] - 1.2 + t as f32 * 0.1, at[1], at[2]];
                let walk = Walks {
                    cell,
                    from: x(t),
                    to: x(t + 1),
                    goes: [2.0, 0.0],
                    rides: false,
                    deck: None,
                };
                yards.go(now, std::iter::once((0, walk)));
            }
            still += usize::from(yards.stats.moved == before);
        }
        println!(
            "{} things, {still} of them stood still, {:?}",
            homes.len(),
            yards.stats
        );
        // Those pushed away before by their neighbours aren't there any more.
        assert!(homes.len() > 20 && still * 10 < homes.len() && yards.stats.held == 0);
    }
}
