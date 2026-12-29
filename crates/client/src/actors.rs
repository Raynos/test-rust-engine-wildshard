//! Whatever lives in a zone: where each actor is, how fine they are drawn, and who is spoken to. Where they are
//! follows from the world's clock, so everybody sees them at the same place and no server has to say it. Only whom one
//! talks to waits for a moment, on this page alone, and then catches up.

use crate::camera::WorldPos;
use crate::crowd::Sight;
use crate::reach::{Reach, What};
use crate::seats::{Comes, Seats};
use actors::talk::{self, Facts};
use actors::{Does, Moment, Now, Rounds, mix, short};
use format::life::{Actor, LEVELS, Life};
use glam::Vec3;
use gpu::crowd::{ASKED, LIGHTS, Share};
use gpu::bodies::{Draw, SUN_TO, SUNS, Scene, Stands, sun_share};
use net::Name;

/// Nobody is drawn: the level after all others.
const GONE: usize = LEVELS;
/// The farthest shape, which is always there.
const LAST: usize = LEVELS - 1;
/// Whoever has a level keeps it a little longer: metres as a part more.
const STAYS: f32 = 1.08;
/// Seconds in which one level grows over into the next.
const GROWS: f32 = 0.25;
/// Smaller than so many pixels nobody is drawn.
const PIXELS: f32 = 2.0;
/// The usual lens: half of what it sees, up and down, one metre ahead.
const LENS: f32 = 0.5774;
/// On a phone a shape is brought before it is needed: so much farther away than it is drawn.
const BEFORE: f32 = 1.2;
/// Instead of a distance: before whoever E would go to, and before them whoever talks, nobody gets a seat.
const FIRST: f32 = -1.0;
const SPEAKS: f32 = -2.0;
/// Where more people are in the picture than there is room for, so many places are left to those who fade away.
const FADES: usize = 8;
/// And up to so many metres whoever can be spoken to comes before all others.
const FIRST_TO: f32 = 60.0;
/// Whoever is so many metres higher or lower is on another floor, and nobody looks at them.
const FLOOR: f32 = 3.0;

#[derive(Clone, Copy, Debug)]
struct One {
    level: usize,
    /// The level that comes, and how much of it is there.
    next: Option<(usize, f32)>,
    /// The light of the ground under them is known.
    lit: bool,
    /// They were in the picture, or their shadow was.
    seen: bool,
    now: Now,
    /// Seconds that they are behind the clock.
    late: f64,
    /// Radians that they have turned from where they would look, and how much they talk or listen.
    turned: f32,
    talks: f32,
    from_eye: Vec3,
    /// Metres from the eye with the usual lens.
    off: f32,
    /// Seconds that one has stood before them while their voice was on its way.
    stood: f32,
}

/// How it stands with a recording.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Voice {
    /// It is here, or there is none.
    Ready,
    Comes,
    /// The net has failed. It is tried again.
    Fails,
}
/// Seconds that one stands before somebody whose voice is still on its way, until one can speak to them without it.
const PATIENCE: f32 = 6.0;
/// The same for the next line of a talk.
const HOLDS: f32 = 3.0;

/// E, or an answer, was pressed in that talk, and what comes then can't be said yet.
#[derive(Clone, Copy, Debug)]
struct Held {
    talk: Talk,
    answer: Option<u32>,
    seconds: f32,
}

/// A talk that goes on.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Talk {
    pub with: usize,
    /// A page of what they say, and the how many-th it is.
    pub page: u32,
    pub line: u32,
}

/// Who looks, in this frame.
#[derive(Clone, Copy, Debug)]
pub struct Watch {
    pub sight: Sight,
    /// The player's own eyes. None: nobody is there on foot, so nobody turns to them.
    pub eyes: Option<WorldPos>,
    /// Seconds of the world's clock.
    pub clock: f64,
    pub dt: f32,
}

#[derive(Debug)]
pub struct Actors {
    rounds: Rounds,
    all: Vec<One>,
    /// By manner: what stands over somebody whom one can press E at.
    hints: Vec<Option<Name>>,
    /// How often each was spoken to since the page was opened.
    times: Vec<u32>,
    hour: f32,
    order: Vec<u16>,
    moments: Vec<Moment>,
    talk: Option<Talk>,
    held: Option<Held>,
    /// Where the light of the ground under them is kept.
    lights: Lights,
    /// Whose light is next, and whether it is looked for in this frame.
    turn: usize,
    looks: bool,
    /// On phones: whose finer shapes are on the card. None: all are.
    seats: Option<Seats>,
    /// The nearest whom E would go to, and how far away. In the densest crowd they still have a seat before all others.
    first: Option<(usize, f32)>,
}

/// The card keeps the light of `LIGHTS` people. In a crowd of more, whoever comes into the picture takes the place of the one
/// who was in it longest ago.
#[derive(Debug)]
struct Lights {
    /// Whose light it is, and the picture that they were last in.
    kept: Vec<(u16, u32)>,
    /// By person: where theirs may be.
    at: Vec<u8>,
    picture: u32,
}
impl Lights {
    fn of(many: usize) -> Self {
        Self {
            kept: (0..many.min(LIGHTS)).map(|i| (i as u16, 0)).collect(),
            at: (0..many).map(|i| (i % LIGHTS) as u8).collect(),
            picture: 0,
        }
    }
    /// Where the light of number `i` is, and whether it is another place than in their last picture. None: all of them are in this picture.
    fn place(&mut self, i: usize) -> Option<(u32, bool)> {
        let had = self.at[i] as usize;
        let is_new = self.kept[had].0 as usize != i;
        let place = if is_new { (0..self.kept.len()).min_by_key(|&k| self.kept[k].1)? } else { had };
        if is_new && self.kept[place].1 == self.picture {
            return None;
        }
        self.kept[place] = (i as u16, self.picture);
        self.at[i] = place as u8;
        Some((place as u32, is_new))
    }
}

/// Who gets the places in the picture if there are more people than places: whoever can be spoken to before all others, and
/// then the nearest. Who isn't in the picture takes none, so a turn of the head finds everybody where they stand.
#[derive(Clone, Copy, Debug, Default)]
struct Room {
    /// How many of those who come first are in the picture, how many of them have a place by now, and how many of the others.
    speak: usize,
    speaks: usize,
    silent: usize,
    most: usize,
}
impl Room {
    fn takes(&mut self, first: bool) -> bool {
        let all = self.most - FADES;
        let (had, most) = match first {
            true => (&mut self.speaks, all),
            false => (&mut self.silent, all.saturating_sub(self.speak)),
        };
        *had += 1;
        *had <= most
    }
}

impl Actors {
    /// `phone`: it has a button, and no E.
    pub fn new(life: &Life, phone: bool) -> Self {
        let many = life.actors.len();
        let one = One {
            level: GONE,
            next: None,
            lit: false,
            seen: false,
            now: Now::NOWHERE,
            late: 0.0,
            turned: 0.0,
            talks: 0.0,
            from_eye: Vec3::ZERO,
            off: 0.0,
            stood: 0.0,
        };
        let hints = life.manners.iter().map(|m| Reach::hint_of(life.word(m.word), phone));
        Self {
            rounds: Rounds::new(life),
            all: vec![one; many],
            hints: hints.collect(),
            times: vec![0; many],
            hour: 0.0,
            order: Vec::with_capacity(many),
            moments: Vec::with_capacity(8),
            talk: None,
            held: None,
            lights: Lights::of(many),
            turn: 0,
            looks: false,
            seats: None,
            first: None,
        }
    }
    /// Their finer shapes come only when they are near.
    pub fn seated(mut self, seats: Option<Seats>) -> Self {
        self.seats = seats;
        self
    }
    /// The next shape that the card needs, after `show`. Say then whether it `came`.
    pub fn comes(&mut self) -> Option<Comes> {
        self.seats.as_mut()?.next_up()
    }
    pub fn came(&mut self, c: Comes, is_there: bool) {
        if let Some(s) = &mut self.seats {
            s.came(c, is_there);
        }
    }

    pub fn talk(&self) -> Option<Talk> {
        self.talk
    }
    fn facts(&self, with: usize) -> Facts {
        Facts { hour: self.hour, times: self.times[with] as f32 }
    }
    /// What they would say first.
    pub fn first(&self, life: &Life, with: usize) -> Option<Talk> {
        let page = talk::first(life, life.actors.get(with)?.talk, &self.facts(with))?;
        Some(Talk { with, page, line: 0 })
    }
    /// E was pressed at somebody: they say their first page.
    pub fn speak(&mut self, life: &Life, with: usize) {
        self.talk = self.first(life, with);
        if self.talk.is_some() {
            self.times[with] += 1;
        }
    }
    /// What this talk goes by: they count as spoken to only for the next one.
    fn known(&self, t: Talk) -> Facts {
        let facts = self.facts(t.with);
        Facts { times: facts.times - 1.0, ..facts }
    }
    /// The nth of the answers that one can give now, counted among all of the page's.
    pub fn answer(&self, life: &Life, t: Talk, nth: usize) -> Option<u32> {
        let page = talk::page(life, life.actors[t.with].talk, t.page);
        talk::answers(life, page, &self.known(t)).nth(nth)
    }
    /// The page after this one, or after that answer. None: it was the last.
    pub fn next(&self, life: &Life, t: Talk, answer: Option<u32>) -> Option<Talk> {
        let page = talk::after(life, life.actors[t.with].talk, t.page, answer, &self.known(t))?;
        Some(Talk { page, line: t.line + 1, ..t })
    }
    /// What is said now and what can come next, whatever one answers.
    pub fn soon<'a>(&'a self, life: &'a Life, t: Talk) -> impl Iterator<Item = Talk> + 'a {
        let answers = (0..).map_while(move |n| self.answer(life, t, n));
        let ways = [None].into_iter().chain(answers.map(Some));
        [t].into_iter().chain(ways.filter_map(move |a| self.next(life, t, a)))
    }
    /// The recordings that could be heard next, the most urgent first: what goes on, then what each would begin with now,
    /// the nearest first, then all that the nearest can say. `wants` says whether to go on.
    pub fn wants(&self, life: &Life, mut wants: impl FnMut(&str) -> bool) {
        let mut want = |with: usize, page| wants(life.word(talk::page(life, life.actors[with].talk, page).sound));
        if let Some(t) = self.talk && !self.soon(life, t).all(|t| want(t.with, t.page)) {
            return;
        }
        let there = || self.order.iter().map(|&i| i as usize).filter(|&i| !self.all[i].now.hidden);
        if !there().filter_map(|i| self.first(life, i)).all(|t| want(t.with, t.page)) {
            return;
        }
        let near = |&i: &usize| self.all[i].from_eye.length() < life.manners[life.actors[i].manner as usize].notices;
        let with = self.talk.map(|t| t.with).or_else(|| there().find(|i| life.actors[*i].talk != format::NONE).filter(near));
        if let Some(i) = with {
            let _ = (0..life.talks[life.actors[i].talk as usize].pages).all(|page| want(i, page));
        }
    }
    /// E for the next page, or an answer. A question goes on only with one of those that can be given.
    pub fn press(&mut self, life: &Life, answer: Option<u32>) {
        let Some(talk) = self.talk else { return };
        let can = match answer {
            None => self.answer(life, talk, 0).is_none(),
            Some(_) => (0..).map_while(|n| self.answer(life, talk, n)).any(|n| Some(n) == answer),
        };
        if can {
            // Whoever presses again waits no longer for it.
            let seconds = self.held.filter(|h| h.talk == talk).map_or(0.0, |h| h.seconds);
            self.held = Some(Held { talk, answer, seconds });
        }
    }
    /// In each frame after the presses: the talk goes on, or is over, once the next line can be heard, or it is just text.
    pub fn follow(&mut self, life: &Life, dt: f32, voice: impl Fn(&str) -> Voice) {
        let Some(h) = self.held.as_mut() else { return };
        h.seconds += dt;
        let h = *h;
        if self.talk != Some(h.talk) {
            self.held = None;
            return;
        }
        let next = self.next(life, h.talk, h.answer);
        if h.seconds >= HOLDS || next.is_none_or(|n| voice(Self::sound(life, n)) != Voice::Comes) {
            (self.talk, self.held) = (next, None);
        }
    }
    /// Somebody has pressed, and the next line is still on its way.
    pub fn holds(&self) -> bool {
        self.held.is_some()
    }
    /// What the page has as the recording of what is said there.
    pub fn sound(life: &Life, t: Talk) -> &str {
        life.word(talk::page(life, life.actors[t.with].talk, t.page).sound)
    }
    pub fn stop(&mut self) {
        self.talk = None;
    }

    /// Where everybody is now, and who can be spoken to. `cell` is the one that they live in. `voice` tells of a
    /// recording.
    pub fn step(&mut self, life: &Life, cell: [i32; 2], l: &Watch, reach: &mut Reach, voice: impl Fn(&str) -> Voice) {
        let half = (l.sight.fov_y / 2.0).tan();
        self.hour = (l.clock / 3600.0).rem_euclid(24.0) as f32;
        self.order.clear();
        self.first = None;
        for (i, one) in self.all.iter_mut().enumerate() {
            let actor = &life.actors[i];
            let manner = &life.manners[actor.manner as usize];
            let part = 1.0 - (-l.dt * manner.ease).exp();
            let spoken_to = self.talk.is_some_and(|t| t.with == i);
            if spoken_to {
                one.late += l.dt as f64;
            } else if one.level == GONE && one.next.is_none() {
                // Nobody sees them jump.
                one.late = 0.0;
            } else {
                one.late = (one.late - l.dt as f64 * manner.hurries as f64).max(0.0);
            }
            one.now = self.rounds.at(life, i, l.clock - one.late);
            let at = WorldPos::new(cell, one.now.at);
            one.from_eye = at.from(l.sight.eye);
            one.off = one.from_eye.length().max(0.1) * half / LENS;
            let to_player = l.eyes.map(|e| e.from(at)).filter(|to| to.y.abs() < FLOOR);
            let far = to_player.map_or(f32::MAX, |to| to.with_y(0.0).length());
            if spoken_to && far > manner.leaves {
                self.talk = None;
            }
            let turns = !one.now.on_way && !one.now.stays && far < manner.notices;
            let wanted = match to_player {
                Some(to) if spoken_to || turns => short(to.x.atan2(to.z) - one.now.yaw),
                _ => 0.0,
            };
            one.turned = short(one.turned + short(wanted - one.turned) * part);
            one.talks += (spoken_to as u8 as f32 - one.talks) * part;
            if !spoken_to && one.talks < 0.01 {
                one.talks = 0.0;
            }
            // Nobody is silent for want of a file that is still on its way, and nobody is dumb because the net is gone.
            let facts = Facts { hour: self.hour, times: self.times[i] as f32 };
            let begins = || talk::first(life, actor.talk, &facts).map(|p| talk::page(life, actor.talk, p));
            let is_near = l.eyes.is_some_and(|e| e.from(at).with_y(0.0).length() <= manner.reach);
            // On a phone they have their shape for a talk first, or as much of it as they will get.
            let levels = &life.forms[actor.form as usize].levels;
            let has_come = self.seats.as_ref().is_none_or(|s| s.is_ready(levels[0]) || s.is_ready(levels[1]));
            let eyes = at.moved(Vec3::Y * manner.eyes * actor.size);
            if !one.now.hidden
                && actor.talk != format::NONE
                && let Some(off) = reach.off(manner.reach, eyes)
                && self.first.is_none_or(|f| off < f.1)
            {
                self.first = Some((i, off));
            }
            if one.now.hidden || spoken_to || !is_near || !has_come {
                one.stood = 0.0;
            } else if self.talk.is_none()
                && let Some(page) = begins()
                && let Some(word) = self.hints[actor.manner as usize]
            {
                let now = voice(life.word(page.sound));
                match now {
                    Voice::Ready => {}
                    Voice::Comes => one.stood += l.dt,
                    // It stays so when the net is back, until the voice is here.
                    Voice::Fails => one.stood = PATIENCE,
                }
                if now == Voice::Ready || one.stood >= PATIENCE {
                    let hint = at.moved(Vec3::Y * manner.hint * actor.size);
                    reach.offer(What::Talk(i as u32), word, manner.reach, eyes, hint);
                }
            }
            self.order.push(i as u16);
        }
        let all = &self.all;
        let off = |i: u16| all[i as usize].off;
        self.order
            .sort_unstable_by(|&a, &b| off(a).total_cmp(&off(b)));
    }

    /// Everybody who can be seen comes into the picture. `light`: which space lights somebody who stands there, in metres of
    /// their cell, and the way to its sun. `shadows`: the nearest throw some, also into the picture from beside it.
    pub fn show(&mut self, life: &Life, l: &Watch, light: impl Fn(Vec3) -> (u32, Vec3), shadows: bool, scene: &mut Scene) {
        scene.clear();
        let cone = l.sight.cone();
        let half = (l.sight.fov_y / 2.0).tan();
        let pixels = l.sight.size[1] as f32 / (2.0 * LENS) * (LENS / half).min(1.0);
        self.looks = !self.looks;
        // The first who gets no shadow has nobody's place to take over: all are gone by there.
        let there = self.order.iter().map(|&i| &self.all[i as usize]).filter(|one| !one.now.hidden);
        let dark_to = there.clone().nth(SUNS).map_or(SUN_TO, |one| one.from_eye.length().min(SUN_TO));
        let mut asked = 0;
        let mut seats = self.seats.as_mut();
        if let Some(s) = &mut seats {
            s.begin();
        }
        self.lights.picture = self.lights.picture.wrapping_add(1);
        // Whether they are in the picture, or may throw a shadow into it.
        let is_in = |one: &One, actor: &Actor| {
            let form = &life.forms[actor.form as usize];
            let (off, round) = (one.from_eye, form.round * actor.size);
            let near = shadows && form.throws() && off.length() < SUN_TO;
            !one.now.hidden
                && (cone.sees(off + Vec3::Y * (form.tall * actor.size / 2.0), round)
                    || (near && cone.sees_near(off, light(one.now.at).1, round)))
        };
        let mut room = (self.all.len() > scene.most()).then(|| {
            let speak = |&(one, a): &(&One, &Actor)| one.is_first(a) && is_in(one, a);
            Room { speak: self.all.iter().zip(&life.actors).filter(speak).count(), most: scene.most(), ..Room::default() }
        });
        for rank in 0..self.order.len() {
            let i = self.order[rank] as usize;
            let (one, actor) = (&mut self.all[i], &life.actors[i]);
            let form = &life.forms[actor.form as usize];
            let tall = form.tall * actor.size;
            let fits = match &mut room {
                Some(room) => {
                    let is = is_in(one, actor);
                    let was = std::mem::replace(&mut one.seen, is);
                    let fits = !one.seen || room.takes(one.is_first(actor));
                    if !fits && !was {
                        // They would have to go before they were there.
                        (one.level, one.next) = (GONE, None);
                    }
                    fits
                }
                None => true,
            };
            let to = match one.now.hidden || !fits {
                true => GONE,
                false => level_for(one.level, one.off, pixels * tall / one.off, &form.until),
            };
            // Whichever way the player looks: a turn of the head changes nothing about who has a seat.
            let to = match &mut seats {
                None => to,
                Some(s) => {
                    let talks = self.talk.is_some_and(|t| t.with == i);
                    let far = one.from_eye.length();
                    let off = match talks {
                        true => SPEAKS,
                        false if self.first.is_some_and(|f| f.0 == i) => FIRST,
                        false => far,
                    };
                    if !one.now.hidden {
                        let near = |level: usize| off < 0.0 || one.off < form.until[level] * BEFORE;
                        (0..2).filter(|&l| near(l)).for_each(|l| s.want(form.levels[l], off));
                    }
                    let to = if talks && to != GONE { 0 } else { to };
                    let to = one.with_seat(to, |level| s.has(form.levels[level]));
                    one.grow(to, l.dt);
                    [Some(one.level), one.next.map(|n| n.0)].into_iter().flatten().filter(|&l| l < LAST).for_each(|l| s.draws(form.levels[l]));
                    to
                }
            };
            if seats.is_none() {
                one.grow(to, l.dt);
            }
            if one.is_gone() {
                continue;
            }
            let seen = cone.sees(one.from_eye + Vec3::Y * (tall / 2.0), form.round * actor.size);
            let (space, to_sun) = light(one.now.at);
            let sun = match shadows && form.throws() && to_sun.y > 0.0 {
                true => one.there() * sun_share(one.from_eye.length(), dark_to),
                false => 0.0,
            };
            let casts = sun > 0.0 && (seen || cone.sees_near(one.from_eye, to_sun, form.round * actor.size));
            if !seen && !casts {
                continue;
            }
            self.moments.clear();
            // Whoever goes must have their feet where their way is, also if they are late.
            let mut add = |does: Does, weight: f32| {
                let which = does.which as usize;
                let of = &life.moves[which];
                let late = if of.speed > 0.0 { one.late } else { 0.0 };
                let own = l.clock - late + own_time(i);
                let time = does.since.map_or(own, f64::from);
                mix(of, life.firsts[which], time, weight, &mut self.moments);
            };
            let was = one.now.did.map_or(0.0, |d| d.1);
            add(one.now.does, (1.0 - was) * (1.0 - one.talks));
            if let Some((did, part)) = one.now.did {
                add(did, part * (1.0 - one.talks));
            }
            add(Does { which: actor.talks, since: None }, one.talks);
            let stands = Stands {
                look: actor.look,
                size: actor.size,
                shadow: form.shadow_of(actor.size),
                feet: one.now.at,
                from_camera: one.from_eye,
                yaw: one.now.yaw + one.turned,
                space,
                own: own_part(i),
                talks: one.talks,
                mouth: 0.0,
                moments: &self.moments,
            };
            let Some((place, is_new)) = self.lights.place(i) else {
                continue;
            };
            let Some(row) = scene.add(&stands) else { break };
            one.lit &= !is_new;
            if casts {
                // As the sun sees them they are small.
                scene.shade(row, &stands, to_sun, sun, Draw { form: actor.form, level: LEVELS as u32 - 2 });
            }
            if !seen {
                continue;
            }
            for (level, share) in one.shares() {
                if level != GONE {
                    let (form, level) = (actor.form, level as u32);
                    scene.draw(row, place, Draw { form, level }, share);
                }
            }
            let [begins, gone] = form.shade;
            let dark = 1.0 - ((one.off - begins) / (gone - begins).max(1e-3)).clamp(0.0, 1.0);
            if dark > 0.0 {
                scene.spot(row, place, dark * one.there());
            }
            // Everybody whose light isn't known yet, and then in turns.
            let ask = !one.lit || (self.looks && i / ASKED == self.turn);
            if ask && asked < ASKED && scene.ask(row, place, !one.lit) {
                asked += 1;
                one.lit = true;
            }
        }
        if self.looks {
            self.turn = (self.turn + 1) % self.all.len().div_ceil(ASKED).max(1);
        }
    }

    /// The card was lost, and the light with it.
    pub fn in_the_dark(&mut self) {
        self.all.iter_mut().for_each(|one| one.lit = false);
    }
}

/// From 0 to 1, another one for everybody.
fn own_part(i: usize) -> f32 {
    let mixed = (i as u32 + 1).wrapping_mul(0x9e37_79b9);
    (mixed >> 16) as f32 / 65536.0
}
/// Not everybody begins with the same foot, or breathes at the same time.
fn own_time(i: usize) -> f64 {
    own_part(i) as f64 * 40.0
}

/// The level for somebody so far away.
fn level_for(now: usize, off: f32, pixels: f32, until: &[f32; LEVELS - 1]) -> usize {
    let more = |stays: bool| if stays { STAYS } else { 1.0 };
    if pixels * more(now != GONE) < PIXELS {
        return GONE;
    }
    let fits = |l: &usize| off < until[*l] * more(now <= *l);
    (0..until.len()).find(fits).unwrap_or(until.len())
}

impl One {
    /// The finest level from that one on whose shape is on the card. The last always is.
    fn with_seat(&self, to: usize, has: impl Fn(usize) -> bool) -> usize {
        if to >= LAST { to } else { (to..LAST).chain((0..to).rev()).find(|&l| has(l)).unwrap_or(LAST) }
    }
    /// Near, and one can speak to them.
    fn is_first(&self, a: &Actor) -> bool {
        a.talk != format::NONE && self.off < FIRST_TO
    }
    fn is_gone(&self) -> bool {
        self.level == GONE && self.next.is_none()
    }
    /// How much of them is there, while they come or go.
    fn there(&self) -> f32 {
        match self.next {
            Some((GONE, part)) => 1.0 - part,
            Some((_, part)) if self.level == GONE => part,
            _ => 1.0,
        }
    }
    fn grow(&mut self, to: usize, dt: f32) {
        if let Some((next, there)) = &mut self.next {
            *there += dt / GROWS;
            if *there >= 1.0 {
                (self.level, self.next) = (*next, None);
            }
        } else if to != self.level {
            self.next = Some((to, 0.0));
        }
    }
    /// How much of a pattern each of its levels has: the finer one always has the first part.
    fn shares(&self) -> [(usize, Share); 2] {
        let Some((next, there)) = self.next else {
            return [(self.level, Share::ALL), (GONE, Share::ALL)];
        };
        let (fine, coarse, part) = if next < self.level {
            (next, self.level, there)
        } else {
            (self.level, next, 1.0 - there)
        };
        let share = |from, to| Share { from, to };
        [(fine, share(0.0, part)), (coarse, share(part, 1.0))]
    }
}

/// A line of `world.folk`: a zone where somebody lives, and what they have.
#[derive(Clone, Debug)]
pub struct Listed {
    pub zone: String,
    pub speaks: bool,
    pub phones: bool,
}
impl Listed {
    pub fn read(line: &str) -> Option<Self> {
        let mut words = line.split_whitespace();
        let zone = words.next()?.to_owned();
        let words: Vec<_> = words.collect();
        // Those who call out there have lines of their own.
        if words.first() == Some(&"call") {
            return None;
        }
        Some(Self { zone, speaks: words.contains(&"voice"), phones: words.contains(&"phones") })
    }
    /// Somebody is there for whoever comes with such a machine.
    pub fn is_for(&self, zone: &str, phone: bool) -> bool {
        self.zone == zone && (self.phones || !phone)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use format::NONE;
    use format::life::{Actor, Form, Leg, Manner, Move, Page, Spot, Way, WayPoint, move_flags};
    use glam::Quat;

    const CELL: [i32; 2] = [2, 5];
    /// No zone's own, only so that something has to be read from the file.
    const MANNER: Manner = Manner {
        word: [0, 4],
        reach: 2.6,
        notices: 6.0,
        leaves: 4.5,
        ease: 5.0,
        turns: 0.45,
        hurries: 0.35,
        eyes: 1.6,
        hint: 2.0,
        reserved: [0; 2],
    };
    /// Somebody who stands, somebody who goes to and fro, and somebody without a word.
    fn life() -> Life {
        let act = |speed| Move { moments: 4, flags: move_flags::LOOPS, seconds: 1.0, speed, ..Default::default() };
        let spot = |z| Spot { at: [0.0, 0.0, z], seats: 1, ..Default::default() };
        let point = |x, part| WayPoint { at: [x, 0.0, 0.0], yaw: 0.0, part };
        let stands = |place| Leg { place, seconds: 1.0, ..Default::default() };
        let goes = |flags| Leg { on_way: 1, does: 1, seconds: 10.0, flags, ..Default::default() };
        let actor = |first_leg, legs, talk| Actor { size: 1.0, first_leg, legs, talk, talks: 2, ..Default::default() };
        let talk = |first_page, pages| format::life::Talk { first_page, pages, ..Default::default() };
        let page = |next| Page { next, ..Default::default() };
        Life {
            forms: vec![Form { levels: [0, 1, 2, 3], until: [4.5, 9.0, 17.0], tall: 1.75, round: 1.6, ..Default::default() }],
            moves: vec![act(0.0), act(1.0), act(0.0)],
            firsts: vec![0, 4, 8],
            spots: vec![spot(-2.0), spot(2.0)],
            ways: vec![Way { points: 2, ..Default::default() }],
            points: vec![point(20.0, 0.0), point(30.0, 1.0)],
            legs: vec![stands(0), goes(0), goes(format::life::leg_flags::BACK), stands(1)],
            actors: vec![actor(0, 1, 0), actor(1, 2, 1), actor(3, 1, NONE)],
            manners: vec![MANNER],
            talks: vec![talk(0, 2), talk(2, 1)],
            pages: vec![page(1), page(NONE), page(NONE)],
            words: "Hail".into(),
            ..Default::default()
        }
    }
    fn looks(at: Vec3, clock: f64) -> Watch {
        let eye = WorldPos::new(CELL, at);
        Watch {
            sight: Sight {
                eye,
                turn: Quat::IDENTITY,
                fov_y: std::f32::consts::FRAC_PI_3,
                size: [1600, 1000],
                follows: Vec3::ZERO,
            },
            eyes: Some(eye),
            clock,
            dt: 1.0 / 60.0,
        }
    }
    struct Stage {
        life: Life,
        actors: Actors,
        reach: Reach,
        scene: Scene,
        clock: f64,
        missing: Vec<&'static str>,
        fails: bool,
    }
    impl Stage {
        fn new() -> Self {
            let life = life();
            Self {
                actors: Actors::new(&life, false),
                life,
                reach: Reach::new(0),
                scene: Scene::default(),
                clock: 0.0,
                missing: vec![],
                fails: false,
            }
        }
        /// With every voice here.
        fn press(&mut self, answer: Option<u32>) {
            self.actors.press(&self.life, answer);
            self.actors.follow(&self.life, 0.0, |_| Voice::Ready);
        }
        fn frames(&mut self, many: usize, at: Vec3) {
            for _ in 0..many {
                self.clock += 1.0 / 60.0;
                let l = looks(at, self.clock);
                self.reach.begin(l.sight.eye, Vec3::NEG_Z, true);
                let here = |sound: &str| match self.missing.contains(&sound) {
                    true if self.fails => Voice::Fails,
                    true => Voice::Comes,
                    false => Voice::Ready,
                };
                self.actors.follow(&self.life, 1.0 / 60.0, here);
                self.actors.step(&self.life, CELL, &l, &mut self.reach, here);
                self.reach.choose(0);
                self.actors.show(&self.life, &l, |_| (0, Vec3::new(0.0, 0.6, 0.8)), true, &mut self.scene);
            }
        }
    }
    const EYE: Vec3 = Vec3::new(0.0, 1.6, 0.0);

    #[test]
    fn whoever_throws_no_shadow_is_drawn_and_costs_none() {
        let mut s = Stage::new();
        s.frames(60, EYE);
        let drawn = s.scene.draws().len();
        assert!(drawn > 0 && !s.scene.shapes().is_empty());
        s.life.forms.iter_mut().for_each(|f| f.shadow = 0.0001);
        s.frames(1, EYE);
        assert!(s.scene.draws().len() >= drawn.min(1) && s.scene.shapes().is_empty());
    }

    #[test]
    fn nobody_is_asked_before_their_voice_is_here() {
        let mut s = Stage::new();
        // The first says "a" and then "b", the one who walks about says "c".
        s.life.words = "Hailabc".into();
        for (n, p) in s.life.pages.iter_mut().enumerate() {
            p.sound = [4 + n as u32, 1];
        }
        let wants = |s: &Stage, most: usize| {
            let mut all = vec![];
            s.actors.wants(&s.life, |sound| {
                all.push(sound.to_owned());
                all.len() < most
            });
            all.concat()
        };
        s.missing = vec!["a", "b", "c"];
        s.frames(1, EYE);
        assert_eq!(s.reach.word(), None);
        // What each begins with, the nearest first, and then what else that one has.
        assert_eq!((wants(&s, 9), wants(&s, 1)), ("acab".into(), "a".into()));
        // Theirs is enough, whatever else is on its way.
        s.missing = vec!["b", "c"];
        s.frames(1, EYE);
        assert_eq!(s.reach.word().as_deref(), Some("E Hail"));
        // While they talk, what comes after it is first.
        s.actors.speak(&s.life, 0);
        s.frames(1, EYE);
        assert!(wants(&s, 9).starts_with("ab"));
        // The next talk begins with something else, if that is here.
        s.actors.stop();
        s.life.conditions = vec![format::life::Condition { fact: format::life::named("times"), is: 0, value: 0.0, of: 0 }];
        s.life.pages[0].conditions = 1;
        s.frames(1, EYE);
        assert_eq!((s.reach.word(), wants(&s, 1)), (None, "b".into()));
        s.missing = vec!["c"];
        s.frames(1, EYE);
        assert_eq!(s.reach.word().as_deref(), Some("E Hail"));
    }
    #[test]
    fn nobody_is_dumb_because_the_net_is_gone() {
        let new = || {
            let mut s = Stage::new();
            s.life.words = "Hailabc".into();
            for (n, p) in s.life.pages.iter_mut().enumerate() {
                p.sound = [4 + n as u32, 1];
            }
            s.missing = vec!["a", "b", "c"];
            s
        };
        // Six seconds before somebody are enough, and walking away begins them anew.
        let mut s = new();
        s.frames(350, EYE);
        assert_eq!(s.reach.word(), None);
        s.frames(1, EYE + Vec3::Z * 9.0);
        s.frames(350, EYE);
        assert_eq!(s.reach.word(), None);
        s.frames(20, EYE);
        assert_eq!(s.reach.word().as_deref(), Some("E Hail"));
        // Nobody waits for what has failed, and it doesn't go when the net is back.
        let mut s = new();
        s.fails = true;
        s.frames(1, EYE);
        assert_eq!(s.reach.word().as_deref(), Some("E Hail"));
        s.fails = false;
        s.frames(1, EYE);
        assert_eq!(s.reach.word().as_deref(), Some("E Hail"));
        // The next line holds a press for three seconds, however often one presses.
        s.actors.speak(&s.life, 0);
        for _ in 0..17 {
            s.actors.press(&s.life, None);
            s.frames(10, EYE);
            assert!(s.actors.holds() && s.actors.talk().unwrap().line == 0);
        }
        s.frames(15, EYE);
        assert!(!s.actors.holds() && s.actors.talk().unwrap().line == 1);
        // What comes in time, or has failed, holds nobody.
        for (missing, fails) in [(vec![], false), (vec!["b"], true)] {
            let mut s = new();
            s.missing = vec!["b"];
            s.actors.speak(&s.life, 0);
            s.actors.press(&s.life, None);
            s.frames(5, EYE);
            assert!(s.actors.holds());
            (s.missing, s.fails) = (missing, fails);
            s.frames(1, EYE);
            assert_eq!(s.actors.talk().unwrap().line, 1);
        }
    }
    #[test]
    fn whoever_is_in_front_can_be_spoken_to_until_all_is_said() {
        let mut s = Stage::new();
        s.frames(1, EYE);
        assert_eq!(s.reach.word().as_deref(), Some("E Hail"));
        s.actors.speak(&s.life, 0);
        s.frames(30, EYE);
        assert_eq!(s.actors.talk(), Some(Talk { with: 0, page: 0, line: 0 }));
        // One doesn't talk to two at once.
        assert_eq!(s.reach.word(), None);
        s.press(None);
        assert_eq!(s.actors.talk().unwrap().line, 1);
        s.press(None);
        assert_eq!(s.actors.talk(), None);
        // A question waits: neither E nor an answer that isn't there gets one past it.
        s.life.answers = vec![
            format::life::Answer { next: 1, ..Default::default() },
            format::life::Answer { next: format::NONE, ..Default::default() },
        ];
        s.life.pages[0].answers = 2;
        s.actors.speak(&s.life, 0);
        s.press(None);
        s.press(Some(2));
        assert_eq!(s.actors.talk().unwrap().page, 0);
        s.press(Some(0));
        assert_eq!(s.actors.talk().unwrap().page, 1);
        s.actors.speak(&s.life, 0);
        s.press(Some(1));
        assert_eq!(s.actors.talk(), None);
        // Who has nothing to say isn't asked.
        s.actors.speak(&s.life, 2);
        assert_eq!(s.actors.talk(), None);
    }
    #[test]
    fn a_door_in_reach_is_shut_while_somebody_talks_and_for_the_press_that_ends_it() {
        let door = touch::Door {
            at: Vec3::new(0.0, 0.0, -1.0),
            reach: 4.0,
            to: Vec3::new(90.0, 0.0, 0.0),
            facing: 0.0,
            out: false,
        };
        let doors = crate::doors::Doors::new(false);
        let mut s = Stage::new();
        s.actors.speak(&s.life, 0);
        // A frame as `draw.rs` has it: all offer, one gets the press, and then the talk hears it.
        let mut frame = |presses: i32, had: i32| {
            s.reach.begin(WorldPos::new(CELL, EYE), Vec3::NEG_Z, true);
            let talks = s.actors.talk().is_some();
            doors.offer(&[door], WorldPos::new(CELL, Vec3::ZERO), talks, &mut s.reach);
            let word = s.reach.word();
            let chosen = s.reach.choose(presses);
            if presses != had && talks {
                s.press(None);
            }
            (word.as_deref() == Some("E Enter"), chosen, s.actors.talk().map(|t| t.line))
        };
        assert_eq!(frame(0, 0), (false, None, Some(0)));
        // E for the next line, and E that ends it.
        assert_eq!(frame(1, 0), (false, None, Some(1)));
        assert_eq!(frame(2, 1), (false, None, None));
        // The door is there again, and only another press opens it.
        assert_eq!(frame(2, 2), (true, None, None));
        assert_eq!(frame(3, 2), (true, Some(What::Enter(0)), None));
    }
    #[test]
    fn walking_away_ends_it() {
        let mut s = Stage::new();
        s.actors.speak(&s.life, 0);
        s.frames(1, EYE + Vec3::Z * 2.0);
        assert!(s.actors.talk().is_some());
        s.frames(1, EYE + Vec3::Z * 2.7);
        assert_eq!(s.actors.talk(), None);
    }
    #[test]
    fn whoever_was_held_up_walks_on_from_there_and_catches_up() {
        let mut s = Stage::new();
        let beside = Vec3::new(21.0, 1.6, 2.0);
        s.frames(60, beside);
        s.actors.speak(&s.life, 1);
        let there = s.actors.all[1].now.at;
        s.frames(180, beside);
        assert!(s.actors.all[1].now.at.distance(there) < 0.02);
        assert!((s.actors.all[1].late - 3.0).abs() < 0.02);
        s.actors.stop();
        let mut last = s.actors.all[1].now.at;
        for _ in 0..600 {
            s.frames(1, beside);
            let now = s.actors.all[1].now.at;
            assert!(now.distance(last) < 1.4 / 60.0);
            last = now;
        }
        assert_eq!(s.actors.all[1].late, 0.0);
        let clock = s.actors.rounds.at(&s.life, 1, s.clock);
        assert_eq!(clock.at, last);
    }
    #[test]
    fn nobody_pops_in_or_changes_at_once() {
        let mut s = Stage::new();
        s.frames(1, EYE);
        assert!(s.actors.all[0].there() < 0.01);
        let mut last = 0.0;
        for _ in 0..40 {
            s.frames(1, EYE);
            let there = s.actors.all[0].there();
            assert!(there - last < 0.08);
            last = there;
        }
        assert_eq!((last, s.actors.all[0].level), (1.0, 0));
        // Two levels at most, and both together are the whole body.
        for z in 0..200 {
            s.frames(1, EYE + Vec3::Z * z as f32 * 0.1);
            let [a, b] = s.actors.all[0].shares();
            assert!(b.0 == GONE && a.1 == Share::ALL || a.1.to == b.1.from && b.1.to == 1.0);
        }
        assert_eq!(s.actors.all[0].level, 3);
    }
    #[test]
    fn a_level_is_kept_a_little_longer() {
        const FOUR: [f32; 3] = [4.5, 9.0, 17.0];
        // Who has only a near one and a far one.
        const TWO: [f32; 3] = [14.0; 3];
        assert_eq!(level_for(0, 4.6, 99.0, &FOUR), 0);
        assert_eq!(level_for(1, 4.6, 99.0, &FOUR), 1);
        assert_eq!(level_for(3, 13.0, 99.0, &TWO), 0);
        assert_eq!(level_for(0, 16.0, 99.0, &TWO), 3);
        assert_eq!(level_for(3, 700.0, 1.9, &FOUR), 3);
        assert_eq!(level_for(GONE, 700.0, 1.9, &FOUR), GONE);
    }
    #[test]
    fn they_turn_to_whoever_comes_near() {
        let mut s = Stage::new();
        // They look to +z, and the player stands to the right of that.
        s.frames(240, Vec3::new(3.0, 1.6, -2.0));
        let turned = s.actors.all[0].turned;
        assert!(
            (turned - std::f32::consts::FRAC_PI_2).abs() < 0.05,
            "{turned}"
        );
        s.frames(240, Vec3::new(9.0, 1.6, -2.0));
        assert!(s.actors.all[0].turned.abs() < 0.05);
        // Whoever sits stays as they sit until somebody speaks to them.
        s.life.legs[0].flags = format::life::leg_flags::STAYS;
        s.frames(240, Vec3::new(2.0, 1.6, -2.0));
        assert!(s.actors.all[0].turned.abs() < 0.05);
        s.actors.speak(&s.life, 0);
        s.frames(240, Vec3::new(2.0, 1.6, -2.0));
        assert!((s.actors.all[0].turned - std::f32::consts::FRAC_PI_2).abs() < 0.05);
    }
    #[test]
    fn a_phone_asks_only_where_the_list_says_so() {
        let all: Vec<_> = ["one", "two phones voice", "three voice phones", "four voice"].into_iter().filter_map(Listed::read).collect();
        let there = |phone: bool| all.iter().filter(|z| z.is_for(&z.zone, phone)).map(|z| z.zone.as_str()).collect::<Vec<_>>().concat();
        assert_eq!((there(false), there(true)), ("onetwothreefour".into(), "twothree".into()));
        assert_eq!(all.iter().map(|z| z.speaks).collect::<Vec<_>>(), [false, true, true, true]);
        assert!(!all[1].is_for("one", true));
    }

    /// A street so full that nobody's zone has one like it: 120 of 120 forms, on a square of 40 m.
    fn crowded() -> Stage {
        let mut s = Stage::new();
        let l = &mut s.life;
        let (stands, form, actor) = (l.legs[0], l.forms[0], l.actors[0]);
        let place = |i: u32| [(i % 12) as f32 * 6.0 - 33.0, 0.0, (i / 12) as f32 * 5.5 - 25.0];
        l.spots = (0..120).map(|i| Spot { at: place(i), seats: 1, ..Default::default() }).collect();
        l.legs = (0..120).map(|place| Leg { place, ..stands }).collect();
        l.forms = (0..120).map(|i| Form { levels: [2 * i, 2 * i + 1, 2 * i + 1, i], until: [4.0, 20.0, 20.0], ..form }).collect();
        l.actors = (0..120).map(|i| Actor { form: i, first_leg: i, legs: 1, ..actor }).collect();
        s.actors = Actors::new(l, true).seated(Some(Seats::of((0..240).map(|i| i % 2).collect(), SEATS)));
        s
    }
    const SEATS: [usize; 2] = format::life::lite::SEATS;
    /// One picture, and what it did to the card. `held`: what lies in each seat of the two kinds.
    fn seated_frame(s: &mut Stage, at: Vec3, turn: Quat, held: &mut [Vec<Option<u32>>; 2]) {
        s.clock += 1.0 / 60.0;
        let mut l = looks(at, s.clock);
        l.sight.turn = turn;
        s.reach.begin(l.sight.eye, turn * Vec3::NEG_Z, true);
        s.actors.step(&s.life, CELL, &l, &mut s.reach, |_| Voice::Ready);
        s.reach.choose(0);
        s.actors.show(&s.life, &l, |_| (0, Vec3::Y), false, &mut s.scene);
        // Whatever is drawn is on the card: the last level always, any other in a seat.
        for d in s.scene.draws().iter().filter(|d| (d.level as usize) < LAST) {
            let shape = s.life.forms[d.form as usize].levels[d.level as usize];
            assert!(held.iter().flatten().any(|h| *h == Some(shape)), "{d:?} isn't there");
        }
        if let Some(c) = s.actors.comes() {
            // It is overwritten now, before that picture is drawn.
            let was = held[c.kind][c.seat].replace(c.shape);
            let shape = |d: &Draw| s.life.forms[d.form as usize].levels[d.level as usize];
            assert!(s.scene.draws().iter().filter(|d| (d.level as usize) < LAST).all(|d| Some(shape(d)) != was));
            s.actors.came(c, true);
        }
    }
    #[test]
    fn whoever_runs_through_a_crowd_never_needs_more_seats() {
        let (mut s, mut held) = (crowded(), SEATS.map(|n| vec![None; n]));
        let (mut most, mut seen) = (0, 0);
        for i in 0..2400 {
            // At a mount's pace, to and fro, and looking round all the time.
            let t = i as f32 / 60.0;
            let at = Vec3::new((t * 0.45).sin() * 19.0, 1.6, (t * 0.31).cos() * 19.0);
            seated_frame(&mut s, at, Quat::from_rotation_y(t * 2.0), &mut held);
            assert!(held[0].len() == SEATS[0] && held[1].len() == SEATS[1]);
            most = most.max(held.iter().flatten().flatten().count());
            // Nobody within 30 m is missing, whoever has a seat.
            if i > 30 {
                for one in s.actors.all.iter().filter(|o| o.from_eye.length() < 30.0) {
                    seen += 1;
                    assert!(one.there() == 1.0 && !one.is_gone(), "somebody is missing at {}", one.from_eye.length());
                }
            }
        }
        assert_eq!(most, SEATS[0] + SEATS[1]);
        assert!(seen > 100_000);
    }
    #[test]
    fn whoever_one_can_speak_to_has_a_seat_first() {
        let (mut s, mut held) = (crowded(), SEATS.map(|n| vec![None; n]));
        let mut offered = 0;
        for i in 0..240 {
            // Somebody else is right before the player every half a second, as if they fell from the sky there.
            let who = (i / 30 * 37 % 120) as usize;
            let at = Vec3::from(s.life.spots[who].at) + Vec3::new(0.0, 1.6, 1.8);
            let had: Vec<_> = held.iter().flatten().flatten().copied().collect();
            seated_frame(&mut s, at, Quat::IDENTITY, &mut held);
            if s.reach.word().is_some() {
                offered += 1;
                assert!(s.life.forms[who].levels.iter().take(2).any(|l| had.contains(l)), "E at {i} for nobody's shape");
            }
        }
        // In all but the first pictures of each: nobody waits for long.
        assert!(offered > 240 - 8 * 20, "{offered}");
        // Whoever talks gets the finest shape, and it goes back to somebody else.
        for who in [5usize, 60] {
            let at = Vec3::from(s.life.spots[who].at) + Vec3::new(0.0, 1.6, 1.8);
            s.actors.speak(&s.life, who);
            (0..60).for_each(|_| seated_frame(&mut s, at, Quat::IDENTITY, &mut held));
            assert_eq!(s.actors.all[who].level, 0);
            s.actors.stop();
        }
    }
    #[test]
    fn in_the_densest_crowd_whoever_one_looks_at_can_be_spoken_to() {
        let (mut s, mut held) = (crowded(), SEATS.map(|n| vec![None; n]));
        // Thirty stand round the player, all in reach, and those behind are nearer.
        for (i, spot) in s.life.spots.iter_mut().enumerate().take(30) {
            let (sin, cos) = (i as f32 * std::f32::consts::TAU / 30.0).sin_cos();
            spot.at = [sin * (1.9 + cos * 0.4), 0.0, cos * -(1.9 + cos * 0.4)];
        }
        let around: Vec<_> = s.life.spots.iter().map(|p| p.at).collect();
        s.actors = Actors::new(&s.life, true).seated(Some(Seats::of((0..240).map(|i| i % 2).collect(), SEATS)));
        for turn in 0..8 {
            let look = Quat::from_rotation_y(turn as f32 * std::f32::consts::FRAC_PI_4);
            (0..90).for_each(|_| seated_frame(&mut s, Vec3::Y * 1.6, look, &mut held));
            let Some(What::Talk(who)) = s.reach.at() else { panic!("E is silent at {turn}") };
            assert!(Vec3::from(around[who as usize]).normalize().dot(look * Vec3::NEG_Z) > AHEAD);
        }
    }
    /// As in `reach.rs`: how far to the side somebody may stand.
    const AHEAD: f32 = 0.35;
    /// 400 on a square of 40 m, most of them without a word: many more than there is room for.
    fn market() -> Stage {
        let mut s = Stage::new();
        let l = &mut s.life;
        let (stands, form, actor) = (l.legs[0], l.forms[0], l.actors[0]);
        let place = |i: u32| [(i % 20) as f32 * 2.0 - 19.0, 0.0, (i / 20) as f32 * 2.0 - 19.0];
        l.spots = (0..400).map(|i| Spot { at: place(i), seats: 1, ..Default::default() }).collect();
        l.legs = (0..400).map(|place| Leg { place, ..stands }).collect();
        l.forms = vec![form];
        let talk = |i: u32| {
            if i % 40 == 7 { actor.talk } else { format::NONE }
        };
        l.actors = (0..400).map(|i| Actor { form: 0, first_leg: i, legs: 1, talk: talk(i), ..actor }).collect();
        s.actors = Actors::new(l, false);
        s
    }
    /// Who is drawn whole, by number.
    fn whole(s: &mut Stage, turn: Quat) -> Vec<usize> {
        s.clock += 1.0 / 60.0;
        let mut l = looks(EYE, s.clock);
        l.sight.turn = turn;
        s.reach.begin(l.sight.eye, turn * Vec3::NEG_Z, true);
        s.actors.step(&s.life, CELL, &l, &mut s.reach, |_| Voice::Ready);
        s.actors.show(&s.life, &l, |_| (0, Vec3::Y), false, &mut s.scene);
        (0..s.actors.all.len())
            .filter(|&i| s.actors.all[i].seen && s.actors.all[i].there() == 1.0 && !s.actors.all[i].is_gone())
            .collect()
    }
    #[test]
    fn in_a_market_the_nearest_in_the_picture_are_there_at_once_whichever_way_one_turns() {
        let mut s = market();
        (0..60).for_each(|_| drop(whole(&mut s, Quat::IDENTITY)));
        for step in 1..80 {
            // Up to half round from one picture to the next.
            let turn = Quat::from_rotation_y((step * step) as f32 * 0.41);
            let (there, cone) = (whole(&mut s, turn), Sight { turn, ..looks(EYE, 0.0).sight }.cone());
            assert!(s.scene.draws().len() <= s.scene.most() * 2);
            let is_in = |i: &usize| cone.sees(s.actors.all[*i].from_eye + Vec3::Y * 0.9, 0.0);
            let near = s.actors.order.iter().map(|&i| i as usize).filter(is_in);
            assert!(near.take(60).all(|i| there.contains(&i)), "somebody near is missing at {step}");
            assert!((7..400).step_by(40).filter(is_in).all(|i| there.contains(&i)), "nobody to speak to at {step}");
            // Nobody has the light of somebody else in the same picture.
            let mut places: Vec<_> = there.iter().map(|&i| s.actors.lights.at[i]).collect();
            places.sort_unstable();
            places.dedup();
            assert_eq!(places.len(), there.len());
            // And then they stay as they look, so that all have come and gone.
            (0..20).for_each(|_| drop(whole(&mut s, turn)));
        }
    }
    #[test]
    fn where_there_is_room_for_all_everybody_keeps_their_own_light() {
        let mut lights = Lights::of(103);
        assert!((0..103).all(|i| lights.place(i) == Some((i as u32, false))));
        let mut lights = Lights::of(LIGHTS + 3);
        lights.picture = 1;
        assert!((0..LIGHTS).all(|i| lights.place(i) == Some((i as u32, false))));
        assert_eq!(lights.place(LIGHTS + 1), None);
        lights.picture = 2;
        assert_eq!(lights.place(LIGHTS + 1), Some((0, true)));
        assert_eq!((lights.place(LIGHTS + 1), lights.place(1)), (Some((0, false)), Some((1, false))));
    }
    #[test]
    fn a_turn_of_the_head_takes_nobodys_seat() {
        let (mut s, mut held) = (crowded(), SEATS.map(|n| vec![None; n]));
        (0..60).for_each(|_| seated_frame(&mut s, EYE, Quat::IDENTITY, &mut held));
        let was = held.clone();
        (0..240).for_each(|i| seated_frame(&mut s, EYE, Quat::from_rotation_y(i as f32 * 0.3), &mut held));
        assert_eq!(held, was);
    }
}
