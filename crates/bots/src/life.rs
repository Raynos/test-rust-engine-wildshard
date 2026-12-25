//! A page without a server: the server's own room, and the bots as people in it, all within the page. They say and
//! hear the same messages as over the network. Nothing here has a file, a thread or a clock: whoever calls it brings
//! the time, the zones, and what is solid in them.
//!
//! Whoever is far from the player glides along ways that are known, and only near by they walk on the real ground.
//! Nobody comes or goes where the player could see it.

use crate::Rng;
use crate::bot::Bot;
use crate::crowd::Crowd;
use crate::data::{Kind, World, put, told};
use crate::day::Places;
use crate::finder::Finder;
use crate::known::Known;
use crate::line::{Pipe, Talk};
use crate::ways::{Stamp, Ways, What};
use client::camera::WorldPos;
use client::naps::all_sit;
use client::who::Who;
use format::{ClipKey, Mover};
use glam::Vec3;
use net::TICK_MS;
use server::room::Room;
use server::wire::{Gone, Wire};
use server::yards::Yards;
use std::sync::Arc;
use touch::Ask;

/// They are in the cells so many round the player's.
const WIDE: i32 = 1;
/// Zones stay while one of their kind is in the cells so many round the player's.
const KEPT: i32 = 2;
/// Pages of solid shapes that they keep, and those that the shared crates keep, at 16 KiB each.
const PAGES: [usize; 2] = [160, 48];
/// Beyond so many metres nobody is seen, and behind the player's back beyond so many.
const UNSEEN: [f32; 2] = [400.0, 60.0];
/// How far behind: the part of the way to them that points where the player looks.
const BEHIND: f32 = -0.25;
/// This part of them is in the player's own cell.
const NEAR: f32 = 0.3;
/// Metres within which the player has company, and seconds without after which somebody comes by.
const COMPANY: f32 = 70.0;
const ALONE: f64 = 1.5;
/// Whoever comes by begins so many metres away at most, and those that are further away run.
const COMES: f32 = 180.0;
const RUNS: f32 = 60.0;
/// Metres within which a way leads past the player.
const PASSES: f32 = 25.0;
/// So many figures one should meet in each zone, each once within so many metres: one more than the three that there
/// have to be, since a page has three bodies and draws whoever has none as the spirit. After so many seconds without a
/// new one somebody comes by who has one, and the next has so many seconds to come.
const FIGURES: usize = 4;
const MEETS: f32 = 45.0;
const DULL: f64 = 10.0;
const NEXT: f64 = 25.0;
/// Seconds between two looks at who should be where.
const LOOKS: f64 = 0.5;
/// So many answers are waited for at once.
const ASKS: usize = 2;

/// Where the player's camera is, and where it looks.
#[derive(Clone, Copy, Debug)]
pub struct Eyes {
    pub at: WorldPos,
    pub ahead: Vec3,
}
impl Eyes {
    /// Whether somebody there can't be seen.
    fn misses(&self, cell: [i32; 2], at: Vec3) -> bool {
        let to = WorldPos::new(cell, at).from(self.at);
        let far = to.length();
        let ahead = self.ahead.with_y(0.0).normalize_or_zero();
        far > UNSEEN[0] || far > UNSEEN[1] && ahead.dot(to.with_y(0.0)) < BEHIND * far
    }
}

/// A zone that is loaded, as the page knows it.
pub struct Zone<'a> {
    /// Its number in the world file.
    pub number: usize,
    /// The first bytes of its file's `root_hash`.
    pub root: [u8; 16],
    /// Winds, water and carries, with those of other zones or without: see `data::texts` and `data::texts_of`.
    pub texts: [&'a str; 3],
    pub movers: &'a [Mover],
    pub keys: &'a [ClipKey],
    /// The file of its ways.
    pub ways: &'a [u8],
}

pub struct Life {
    room: Room,
    crowd: Crowd,
    /// Of each bot, in the order of the crowd.
    lines: Vec<(Pipe, Talk)>,
    /// The player's end.
    page: Pipe,
    cells: Vec<u32>,
    /// So many there should be.
    people: usize,
    key: [u8; 16],
    /// Milliseconds since 1970 at the time 0.
    began: f64,
    /// When it last went on, and looked who should be where, and somebody was near the player.
    last: f64,
    looks_at: f64,
    company_at: f64,
    /// The figures that the player has met in this zone, and when the next may come by.
    met: Vec<Who>,
    dull_at: f64,
    home: Option<[i32; 2]>,
    /// What was asked for and hasn't come, and what waits until it is its turn.
    asked: Vec<Ask>,
    waits: Vec<Ask>,
    rng: Rng,
    pub notes: Vec<String>,
}

impl Life {
    /// A world of these kinds of zones, none of which is here yet. `cells`: the kind of each, row by row. `began`:
    /// milliseconds since 1970 at the time 0 of all that follows. `seed`: any number.
    pub fn new(names: &[String], cells: Vec<u32>, began: f64, seed: u32) -> Life {
        let side = (cells.len() as f64).sqrt() as usize;
        let kinds = names.iter().map(|n| Kind::empty(n)).collect();
        let world = Arc::new(World::of(kinds, cells.clone()));
        let finder = Finder::knowing(Known::new(seed));
        // The page's own person and all bots, and a few that have just left.
        let mut room = Room::of(64);
        let mut rng = Rng(seed);
        let key = [(); 16].map(|()| (rng.roll() * 256.0) as u8);
        room.bot_key = Some(key);
        room.yards = Some(Yards::without_files(side, PAGES[1]));
        let (page, other) = Pipe::pair();
        room.enter(Box::new(other), 0);
        Life {
            room,
            crowd: Crowd::new(world, finder, Places::default(), 0, PAGES[0]),
            lines: Vec::new(),
            page,
            cells,
            people: 0,
            key,
            began,
            last: 0.0,
            looks_at: 0.0,
            company_at: 0.0,
            met: Vec::new(),
            dull_at: 0.0,
            home: None,
            asked: Vec::new(),
            waits: Vec::new(),
            rng,
            notes: Vec::new(),
        }
    }

    /// A zone is loaded. False if its ways were made for another file: then nobody goes there.
    pub fn open(&mut self, z: &Zone) -> bool {
        let Some(name) = self.crowd.world.kinds.get(z.number).map(|k| k.name.clone()) else {
            return false;
        };
        let Some(ways) = Ways::read(z.ways) else {
            self.notes.push(format!("{name}: its ways can't be read"));
            return false;
        };
        if ways.stamp != Stamp(z.root, told(z.texts, &name)) {
            let note = format!("{name}: its ways are those of another file, so nobody goes there");
            self.notes.push(note);
            return false;
        }
        let kind = Kind::told(&name, z.texts, z.movers, z.keys, &mut self.notes);
        let stops = kind.spots.lifts.iter().map(|l| l.stops.len()).collect();
        if let (Some((loose, carries, water)), Some(yards)) = (kind.shared(), &mut self.room.yards)
        {
            yards.add(z.number as u32, &self.cells, loose, carries, water);
        }
        let Some(world) = Arc::get_mut(&mut self.crowd.world) else {
            return false;
        };
        self.crowd.places.keep_to(z.number, &kind.spots, &ways);
        world.kinds[z.number] = kind;
        if let Some(home) = self.home {
            world.allow(home, WIDE);
        }
        world.tell(&mut self.crowd.touch, z.number, true);
        if let Some(known) = self.crowd.finder.knows() {
            known.put(z.number, ways, stops);
        }
        true
    }

    /// Forgets a zone that is far from the player, if there is one, and gives its number: `open` brings it back. In a
    /// world of few kinds all of them stay.
    pub fn close(&mut self) -> Option<usize> {
        let count = self.crowd.world.kinds.len();
        let home = self.home.filter(|_| !all_sit(count))?;
        let kind = (0..count).find(|k| {
            let in_there = |b: &Bot| self.crowd.world.kind(b.body.cell) == Some(*k);
            self.crowd.world.is_left(*k, home, KEPT) && !self.crowd.bots.iter().any(in_there)
        })?;
        let world = Arc::get_mut(&mut self.crowd.world)?;
        world.kinds[kind] = Kind::empty(&world.kinds[kind].name);
        self.crowd.touch.lose(kind as u32);
        self.crowd.places.forget(kind);
        if let Some(known) = self.crowd.finder.knows() {
            known.forget(kind);
        }
        if let Some(yards) = &mut self.room.yards {
            yards.remove(kind as u32);
        }
        self.waits.retain(|a| {
            let (Ask::Tables { zone } | Ask::Page { zone, .. }) = a;
            *zone as usize != kind
        });
        Some(kind)
    }

    /// On a phone: mounts would have to be loaded, and boards are there anyway.
    pub fn only_boards(&mut self) {
        if let Some(world) = Arc::get_mut(&mut self.crowd.world) {
            world.only_boards = true;
        }
    }

    /// So many there should be from now on. Those who are too many go when nobody sees it.
    pub fn should_be(&mut self, people: usize) {
        self.people = people.min(40);
    }
    pub fn people(&self) -> usize {
        self.crowd.bots.len()
    }

    /// The player says something, as to a server.
    pub fn hear(&mut self, word: &[u8]) -> Result<(), Gone> {
        self.page.send(&mut |to| {
            let len = word.len().min(to.len());
            to[..len].copy_from_slice(&word[..len]);
            len
        })
    }
    /// The next message for the player, and how long it is.
    pub fn tell(&mut self, to: &mut [u8]) -> Result<Option<usize>, Gone> {
        self.page.hear(to)
    }

    /// The next solid shape that somebody should bring, if there is any and not too many are on their way.
    pub fn wants(&mut self) -> Option<Ask> {
        let yards = self.room.yards.iter_mut();
        let new = yards.flat_map(|y| y.wants.drain(..));
        for ask in new.chain(self.crowd.world.wants()) {
            if !self.asked.contains(&ask) && !self.waits.contains(&ask) {
                self.waits.push(ask);
            }
        }
        if self.waits.is_empty() || self.asked.len() >= ASKS {
            return None;
        }
        let ask = self.waits.remove(0);
        self.asked.push(ask);
        Some(ask)
    }
    /// The answer to that. None: it can't be had.
    pub fn bring(&mut self, ask: Ask, words: Option<&[u32]>) {
        self.asked.retain(|a| *a != ask);
        put(&mut self.crowd.touch, ask, words);
        if let Some(y) = &mut self.room.yards {
            y.put(ask, words);
        }
    }

    /// One tick of the world, at `now` milliseconds: every `TICK_MS`, or less often on a slow device.
    pub fn go(&mut self, now: f64, eyes: Option<Eyes>) {
        let dt = ((now - self.last) / 1000.0) as f32;
        self.last = now;
        for (bot, (pipe, talk)) in self.crowd.bots.iter_mut().zip(&mut self.lines) {
            // It can't be lost, but if it ever is the bot is put somewhere anew, with a new one.
            bot.is_lost |= talk.hear(pipe, now, bot.body.cell).is_err();
        }
        if now >= self.looks_at {
            self.looks_at = now + LOOKS * 1000.0;
            self.places(now, eyes);
        }
        self.crowd.seen_from(eyes.map(|e| e.at));
        let mut talks: Vec<&mut Talk> = self.lines.iter_mut().map(|l| &mut l.1).collect();
        self.crowd.go(&mut talks, now, dt);
        for (bot, (pipe, talk)) in self.crowd.bots.iter_mut().zip(&mut self.lines) {
            let me = bot.me(&self.crowd.touch);
            bot.is_lost |= talk.say(pipe, now, &me).is_err();
        }
        // Their names never get anywhere.
        self.crowd.log.clear();
        self.room.go(now as u32);
    }

    /// Sees to it that there are enough of them, and some near the player.
    fn places(&mut self, now: f64, eyes: Option<Eyes>) {
        let Some(eyes) = eyes else { return };
        let here = eyes.at.cell;
        if self.home != Some(here) {
            self.home = Some(here);
            self.company_at = now;
            self.met.clear();
            self.dull_at = now + DULL * 1000.0;
            if let Some(world) = Arc::get_mut(&mut self.crowd.world) {
                world.allow(here, WIDE);
            }
        }
        let far = |b: &Bot| {
            WorldPos::new(b.body.cell, b.body.feet())
                .from(eyes.at)
                .length()
        };
        let hidden = |b: &Bot| eyes.misses(b.body.cell, b.body.feet());
        // One at a time, so that it never costs much.
        if self.crowd.bots.len() > self.people {
            if let Some(i) = self.crowd.bots.iter().position(hidden) {
                self.crowd.bots.remove(i);
                self.lines.remove(i);
            }
            return;
        }
        if self.crowd.bots.iter().any(|b| far(b) < COMPANY) {
            self.company_at = now;
        }
        for b in self.crowd.bots.iter().filter(|b| far(b) < MEETS) {
            let figure = b.figure(&self.crowd.world);
            if !self.met.contains(&figure) {
                self.met.push(figure);
                self.dull_at = now + DULL * 1000.0;
            }
        }
        let world = self.crowd.world.clone();
        if world.allowed.is_empty() {
            return;
        }
        let is_open = world.is_allowed(here);
        let alone = is_open && now - self.company_at > ALONE * 1000.0;
        let new = |b: &Bot| !self.met.contains(&b.figure(&world));
        let dull = self.met.len() < FIGURES && now > self.dull_at;
        let dull = is_open && dull && self.crowd.bots.iter().any(new);
        let comes = alone || dull;
        let many = self.crowd.bots.iter().filter(|b| b.body.cell == here);
        let few = is_open && (many.count() as f32) < self.people as f32 * NEAR;
        let outside = |b: &Bot| b.is_lost || !world.is_allowed(b.body.cell);
        let bots = &self.crowd.bots;
        // Who can be put elsewhere: whoever is lost, or else whoever is furthest away.
        let lost = bots.iter().position(|b| outside(b) && hidden(b));
        let furthest = || {
            let free = |b: &(usize, &Bot)| hidden(b.1) && (comes || b.1.body.cell != here);
            let all = bots.iter().enumerate().filter(free);
            // First whoever the player hasn't met here.
            let best =
                all.max_by(|a, b| (new(a.1).cmp(&new(b.1))).then(far(a.1).total_cmp(&far(b.1))));
            best.map(|b| b.0)
        };
        let who = if bots.len() < self.people {
            None
        } else if let Some(i) = lost {
            Some(i)
        } else if comes || few {
            let Some(i) = furthest() else { return };
            Some(i)
        } else {
            return;
        };
        // At the corner of a zone no way may lead by. That must not keep all the others away.
        let by = comes.then(|| self.way_in(&world, here, &eyes, true));
        let by = by.flatten();
        let comes_by = by.is_some();
        let mut found = by.map(|w| (here, w));
        if found.is_none() && few {
            let way = self.way_in(&world, here, &eyes, false);
            found = way.map(|w| (here, w));
        }
        if found.is_none() && (who.is_none() || who == lost) {
            let any = self.rng.one(&world.allowed);
            let cell = any.copied().unwrap_or(here);
            let way = self.way_in(&world, cell, &eyes, false);
            found = way.map(|w| (cell, w));
        }
        let Some((cell, (way, runs))) = found else {
            return;
        };
        if alone && comes_by {
            // The next one only if this one doesn't come after all.
            self.company_at = now + 20_000.0;
        }
        if comes && comes_by {
            self.dull_at = now + NEXT * 1000.0;
        }
        let number = who.map_or_else(|| self.free_number(), |i| self.crowd.bots[i].number);
        let mut bot = match who {
            Some(i) => {
                self.lines.remove(i);
                self.crowd.bots.remove(i)
            }
            None => Bot::new(number, &world),
        };
        bot.put(&world, cell, way, runs);
        bot.is_lost = false;
        self.crowd.put(bot);
        let (pipe, other) = Pipe::pair();
        self.room.enter(Box::new(other), now as u32);
        let mut talk = Talk::new(number, self.began);
        talk.begin(now, Some(self.key));
        self.lines.push((pipe, talk));
    }

    fn free_number(&self) -> usize {
        let taken = |n: &usize| self.crowd.bots.iter().any(|b| b.number == *n);
        (0..).find(|n| !taken(n)).unwrap_or(0)
    }

    /// A way that begins where the player doesn't see it. `comes`: past the player.
    fn way_in(
        &mut self,
        world: &World,
        cell: [i32; 2],
        eyes: &Eyes,
        comes: bool,
    ) -> Option<(Vec<Vec3>, bool)> {
        let kind = world.kind(cell)?;
        let rng = &mut self.rng;
        let ways = self.crowd.finder.knows()?.of(kind)?;
        // Nobody begins in the water.
        let is_dry = |n: u16| ways.places[usize::from(n)].what != What::Swim;
        let dry: Vec<&crate::ways::Way> = ways
            .ways
            .iter()
            .filter(|w| is_dry(w.from) && is_dry(w.to))
            .collect();
        let from_eyes = |p: Vec3| WorldPos::new(cell, p).from(eyes.at).length();
        // Any of them, evenly by their length.
        let mut any = || {
            let w = rng.one(&dry)?;
            let k = (rng.roll() * (w.points.len() - 1) as f32) as usize;
            let p = w.points.get(k..k + 2)?;
            let at = p[0].lerp(p[1], rng.roll());
            eyes.misses(cell, at).then_some((at, k, *w))
        };
        if !comes {
            let (at, k, w) = (0..64).find_map(|_| any())?;
            let mut way = vec![at];
            way.extend(&w.points[k + 1..]);
            return Some((way, false));
        }
        // Along a way that leads past the player, from where nobody sees it begin.
        let mut short: Vec<(f32, Vec<Vec3>)> = Vec::new();
        for w in &ways.ways {
            let far = w.points.iter().map(|p| from_eyes(*p)).enumerate();
            let Some((k, _)) = far
                .filter(|f| f.1 < PASSES)
                .min_by(|a, b| a.1.total_cmp(&b.1))
            else {
                continue;
            };
            // Back from there, and if that isn't far enough, along those that lead to where it begins.
            let befores = ways
                .ways
                .iter()
                .filter(|b| b.to == w.from && b.from != w.to);
            for before in std::iter::once(None).chain(befores.map(Some)) {
                let own = w.points[..=k].iter().rev();
                let more = before.iter().flat_map(|b| b.points.iter().rev().skip(1));
                let mut back: Vec<Vec3> = Vec::new();
                let mut long = 0.0;
                for p in own.chain(more) {
                    long += back.last().map_or(0.0, |l| l.distance(*p));
                    back.push(*p);
                    if long > COMES || eyes.misses(cell, *p) {
                        break;
                    }
                }
                if long < COMES && back.last().is_some_and(|p| eyes.misses(cell, *p)) {
                    back.reverse();
                    back.extend(&w.points[k + 1..]);
                    short.push((long, back));
                }
            }
        }
        // One of the shortest, not always the same.
        short.sort_by(|a, b| a.0.total_cmp(&b.0));
        let best = short.first().map_or(0.0, |s| s.0 * 1.3);
        short.truncate(short.iter().take_while(|s| s.0 <= best).count().min(4));
        if !short.is_empty() {
            let (long, way) =
                short.swap_remove((rng.roll() * short.len() as f32) as usize % short.len());
            return Some((way, long > RUNS));
        }
        let mut starts: Vec<_> = (0..256).filter_map(|_| any()).collect();
        starts.retain(|s| from_eyes(s.0) < COMES);
        starts.sort_by(|a, b| from_eyes(a.0).total_cmp(&from_eyes(b.0)));
        // To the place on any way that is nearest to the player, and on to where that leads.
        let mut near: Option<(f32, usize, usize)> = None;
        for (i, w) in ways.ways.iter().enumerate() {
            for (k, p) in w.points.iter().enumerate() {
                let far = from_eyes(*p);
                if near.is_none_or(|n| far < n.0) {
                    near = Some((far, i, k));
                }
            }
        }
        let (_, i, k) = near?;
        let by = &ways.ways[i];
        for (at, ..) in starts.into_iter().step_by(4).take(8) {
            let Some(mut way) = ways.from_here(at, by.from.into(), false) else {
                continue;
            };
            way.extend(&by.points[..=k]);
            let long: f32 = way.windows(2).map(|p| p[0].distance(p[1])).sum();
            // Not round half the zone, and no more than needed of it if it comes by before that.
            let passes = way.iter().position(|p| from_eyes(*p) < COMPANY * 0.3);
            if long < COMES * 2.0 || passes.is_some() {
                way.extend(&by.points[k + 1..]);
                return Some((way, long > RUNS));
            }
        }
        None
    }

    /// The people that the crowd has near a place, for trials: how far each is, and whether it can be seen.
    pub fn seen(&self, eyes: &Eyes) -> Vec<(usize, f32, bool)> {
        let one = |b: &Bot| {
            let at = WorldPos::new(b.body.cell, b.body.feet());
            let is_seen = !eyes.misses(b.body.cell, b.body.feet());
            (b.number, at.from(eyes.at).length(), is_seen)
        };
        self.crowd.bots.iter().map(one).collect()
    }
    /// For trials.
    pub fn crowd(&self) -> &Crowd {
        &self.crowd
    }
}

const _: () = assert!(TICK_MS == 50);

#[cfg(test)]
mod tests {
    use super::*;
    use crate::body::Body;
    use crate::data::{made, texts_of};
    use crate::ways::{Place, Way};

    /// A square of ways round the floor of 180 m.
    fn square() -> Ways {
        let at = [(80.0, 0.0), (0.0, 80.0), (-80.0, 0.0), (0.0, -80.0)];
        let at = at.map(|(x, z)| Vec3::new(x, 0.0, z));
        let mut all = Ways {
            stamp: Stamp([1; 16], told(["", "", ""], "made")),
            ..Ways::default()
        };
        for (i, at) in at.into_iter().enumerate() {
            all.places.push(Place {
                what: What::Gate(i as u8),
                at,
                aboard: vec![],
            });
        }
        for i in 0..4 {
            for j in [(i + 1) % 4, (i + 3) % 4] {
                all.ways.push(Way {
                    from: i as u16,
                    to: j as u16,
                    rides: true,
                    points: (0..=10)
                        .map(|k| at[i].lerp(at[j], k as f32 / 10.0))
                        .collect(),
                });
            }
        }
        all
    }

    struct Trial {
        life: Life,
        files: World,
        now: f64,
        eyes: Eyes,
    }
    impl Trial {
        fn new(root: u8) -> (Trial, bool) {
            let files = made::world(&made::floor());
            let mut life = Life::new(&["made".into()], vec![0], 1.7e12, 5);
            let ways = square().write();
            let is_open = life.open(&Zone {
                number: 0,
                root: [root; 16],
                texts: ["", "", ""],
                movers: &[],
                keys: &[],
                ways: &ways,
            });
            let eyes = Eyes {
                at: WorldPos::new([0, 0], Vec3::new(0.0, 1.7, 70.0)),
                ahead: Vec3::Z,
            };
            let now = 0.0;
            (
                Trial {
                    life,
                    files,
                    now,
                    eyes,
                },
                is_open,
            )
        }
        fn go(&mut self) {
            self.now += 50.0;
            self.life.go(self.now, Some(self.eyes));
            while let Some(ask) = self.life.wants() {
                let words = self.files.answer(ask);
                self.life.bring(ask, words.as_deref());
            }
        }
    }

    #[test]
    fn somebody_comes_by_and_nobody_comes_or_goes_in_view() {
        let (mut t, is_open) = Trial::new(1);
        assert!(is_open, "{:?}", t.life.notes);
        t.life.should_be(6);
        // The page's own side, by the messages of a server.
        let mut talk = Talk::new(99, 1.7e12);
        talk.begin(0.0, None);
        let touch = t.files.touch(true);
        let me = Body::new([0, 0], t.eyes.at.pos).me(&touch, None);
        let mut was: Vec<(usize, f32, bool)> = Vec::new();
        let (mut first, mut heard) = (None, 0);
        for n in 0..2400 {
            t.go();
            if n == 1800 {
                t.life.should_be(2);
                // Here all stay where their way ends, and nobody goes while they are seen: so the player leaves.
                t.eyes.at.pos.z = 500.0;
            }
            let is = t.life.seen(&t.eyes);
            for (who, far, sees) in &is {
                let new = !was.iter().any(|w| w.0 == *who);
                assert!(!(new && *sees), "{who} appears {far:.0} m away");
                if *sees && *far < 40.0 {
                    first.get_or_insert(t.now / 1000.0);
                }
            }
            for (who, far, sees) in &was {
                let gone = !is.iter().any(|w| w.0 == *who);
                assert!(!(gone && *sees), "{who} vanishes {far:.0} m away");
            }
            was = is;
            talk.hear(&mut t.life.page, t.now, [0, 0]).unwrap();
            talk.say(&mut t.life.page, t.now, &me).unwrap();
            heard = heard.max(talk.people.others(t.now, &|_, _| None).len());
        }
        assert!(
            first.is_some_and(|s| s < 30.0),
            "first seen after {first:?} s"
        );
        assert_eq!(t.life.people(), 2);
        assert!(heard >= 5, "the page has heard of {heard}");
    }

    /// A world of 41 x 41 cells and 30 kinds, whose own cell is in the middle: all others are far from there.
    #[test]
    fn a_zone_far_behind_is_forgotten_and_comes_back() {
        let names: Vec<String> = (0..30).map(|n| format!("zone-{n}")).collect();
        let mut cells = vec![1; 41 * 41];
        cells[20 * 41 + 20] = 0;
        let mut life = Life::new(&names, cells.clone(), 1.7e12, 5);
        let list = "loose 1\nbox crate 0.4 0.4 0.4 0 0.4 0 40\nat 3 0 0 0 0 0 1 1\n";
        let walk = format!("winds 1\n{list}water 1\ncell 2\nrow 0 0 -5 0*4\n");
        let texts = texts_of(&walk, "zone-0");
        let texts = texts.each_ref().map(String::as_str);
        // What the ways were made for says the same as the zone's own text.
        let world = format!("zone zone-7\nwinds 1\nzone zone-0\nwinds 1\n{list}zone zone-9\nwinds 1\n");
        let water = "zone zone-0\nwater 1\ncell 2\nrow 0 0 -5 0*4\n";
        let stamp = told([&world, water, ""], "zone-0");
        assert_eq!(stamp, told(texts, "zone-0"));
        let ways = Ways {
            stamp: Stamp([1; 16], stamp),
            ..square()
        };
        let ways = ways.write();
        let zone = Zone {
            number: 0,
            root: [1; 16],
            texts,
            movers: &[],
            keys: &[],
            ways: &ways,
        };
        life.should_be(3);
        let mut now = 0.0;
        let mut stays = |life: &mut Life, x: i32| {
            let mut closed = vec![];
            for _ in 0..400 {
                now += 50.0;
                let at = WorldPos::new([x, 0], Vec3::Y * 1.7);
                let ahead = Vec3::Z;
                life.go(now, Some(Eyes { at, ahead }));
                while let Some(ask) = life.wants() {
                    life.bring(ask, None);
                }
                closed.extend(life.close());
            }
            closed
        };
        for _ in 0..3 {
            assert!(life.open(&zone), "{:?}", life.notes);
            assert_eq!(life.crowd.touch.under_water(&[NEAR_IT], Vec3::Y * -1.0), Some(1.0));
            assert_eq!(life.room.yards.as_ref().unwrap().homes().len(), 1);
            assert_eq!(stays(&mut life, 2), [], "two cells away it stays");
            assert_eq!(stays(&mut life, 3), [0], "three cells away it goes, once");
            assert_eq!(life.crowd.touch.under_water(&[NEAR_IT], Vec3::Y * -1.0), None);
            assert!(life.room.yards.as_ref().unwrap().homes().is_empty());
            assert!(life.crowd.finder.ways_of(0).is_none() && !life.crowd.world.kinds[0].is_solid());
            assert_eq!(life.crowd.world.kinds[0].name, "zone-0");
        }
        // Of few kinds none goes.
        let mut few = Life::new(&names[..10], cells, 1.7e12, 5);
        assert!(few.open(&zone));
        assert_eq!(stays(&mut few, 9), []);
    }
    const NEAR_IT: touch::Near = touch::Near {
        zone: 0,
        at: Vec3::ZERO,
    };

    #[test]
    fn where_no_way_leads_by_the_others_come_all_the_same() {
        let (mut t, _) = Trial::new(1);
        t.life.should_be(6);
        // Every way is over 180 m away.
        t.eyes.at.pos = Vec3::new(270.0, 1.7, 270.0);
        (0..400).for_each(|_| t.go());
        assert_eq!(t.life.people(), 6);
    }

    #[test]
    fn with_the_ways_of_another_file_nobody_comes() {
        let (mut t, is_open) = Trial::new(2);
        assert!(!is_open && t.life.notes.len() == 1);
        t.life.should_be(6);
        (0..400).for_each(|_| t.go());
        assert_eq!(t.life.people(), 0);
    }
}
