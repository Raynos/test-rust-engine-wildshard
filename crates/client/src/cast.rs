//! Gets whatever lives in a zone to the card and has it talk. `world.folk` beside the world names the zones that have
//! such a file, a line for each, and `name.wslife` is that file: it comes when one is in the zone and it is due (`due.rs`).
//! One zone's life is here at a time. A zone with `voice` behind its name has a `name.wsvoice` too.
//!
//! Phones get `name.wslite` instead, where the word `phones` stands behind the name. In all other zones nobody is there, and
//! nothing is asked for: whoever makes the world says so, without another page.

use std::cell::RefCell;
use std::rc::Rc;

use format::life::Life;
use gpu::bodies::{BodyPainter, Parts, Read};
use glam::Vec3;
use gpu::renderer::Renderer;
use wasm_bindgen_futures::spawn_local;

use crate::actors::{Actors, Listed, Talk, Voice, Watch};
use crate::calls::{Call, Caller, Calls};
use crate::camera::WorldPos;
use crate::due::{Due, is_left};
use crate::params::Params;
use crate::reach::{Reach, What};
use crate::seats::Seats;
use crate::voices::{Line, Voices};
use crate::winds::Coming;
use crate::world::World;

pub(crate) type Inbox<T> = Rc<RefCell<Option<Result<T, String>>>>;

struct Here {
    zone: String,
    life: Rc<Life>,
    actors: Actors,
    voices: Option<Voices>,
    /// Those who call out, and the call that is due, until the page has it.
    calls: Calls,
    call: Option<Call>,
    /// For whom lines were last looked up: who talks, who could, and which lines were here.
    heard: (Option<Talk>, Option<What>, u32),
}

fn voice_of(voices: &Option<Voices>, sound: &str) -> Voice {
    voices.as_ref().map_or(Voice::Ready, |v| v.voice(sound))
}

/// How far a zone's file has come.
enum Stage {
    Fetched(Inbox<Read>),
    Filled(Box<Parts>),
    Made(Inbox<BodyPainter>),
}

pub struct Cast {
    /// False: nobody is wanted. Then nothing is fetched, not even the list, and there is nobody whom E could be for.
    on: bool,
    phone: bool,
    list: Coming<(Vec<Listed>, Vec<Caller>)>,
    zones: Vec<Listed>,
    callers: Vec<Caller>,
    /// Those whose file can't be had.
    failed: Vec<String>,
    comes: Option<(String, Stage)>,
    /// `go` is told what it says.
    pub due: Due,
    /// Whose life is here, and where they were last seen.
    here: Option<Here>,
    cell: [i32; 2],
    /// Presses of E and Esc, and the answers: `In::Answer`.
    presses: [i32; 3],
    /// What the page was last told, and that it doesn't know the look of this zone's talks yet.
    told: Option<Talk>,
    /// That what is said has no voice because of the net, and that a press waits: as the page knows it.
    told_voice: [bool; 2],
    new_look: bool,
}

/// Does it over some frames, and puts there what came of it.
pub(crate) fn later<T: 'static>(job: impl Future<Output = Result<T, String>> + 'static) -> Inbox<T> {
    let inbox = Inbox::default();
    let there = inbox.clone();
    spawn_local(async move {
        let done = job.await;
        *there.borrow_mut() = Some(done);
    });
    inbox
}

impl Cast {
    pub fn new(on: bool, phone: bool, presses: [i32; 3]) -> Self {
        let read = |text: &str| {
            Ok((text.lines().filter_map(Listed::read).collect(), text.lines().filter_map(Caller::read).collect()))
        };
        Self {
            on,
            phone,
            list: Coming::new("folk", read),
            zones: Vec::new(),
            callers: Vec::new(),
            failed: Vec::new(),
            comes: None,
            due: Due::default(),
            here: None,
            cell: [0; 2],
            presses,
            told: None,
            told_voice: [false; 2],
            new_look: false,
        }
    }

    /// The card was lost, and all that was on it.
    pub fn new_card(&mut self) {
        (self.comes, self.here) = (None, None);
    }

    /// Before each picture. `is_due`: whoever lives here may be asked for by now. Returns what went wrong, once.
    pub fn go(
        &mut self,
        r: &mut Renderer,
        p: &Params,
        world: &World,
        looks: Watch,
        is_due: bool,
        reach: &mut Reach,
    ) -> Option<String> {
        if !self.on {
            return None;
        }
        if is_due && let Some(Ok(list)) = self.list.come(p) {
            (self.zones, self.callers) = list;
        }
        let wrong = self.come(r, p, world, looks, is_due);
        // On a lean computer they are 50 to 70 MB of the card's memory. A cell further on nobody sees them any more, and they go.
        if r.pools.sizes.trials.lean && let Some(here) = &self.here {
            let lives = |cell| world.name_at(cell).is_some_and(|n| n == here.zone);
            let eye = looks.sight.eye.cell;
            if !lives(eye) && (!lives(self.cell) || (0..2).any(|i| (eye[i] - self.cell[i]).abs() > 1)) {
                (r.bodies, self.here) = (None, None);
            }
        }
        let Some(Here { zone, life, actors, voices, calls, call, .. }) = &mut self.here else {
            return wrong;
        };
        let hoarse = voices.as_mut().and_then(|v| v.come(looks.dt));
        let lives = |cell| world.name_at(cell).is_some_and(|n| n == zone);
        let eye = looks.sight.eye.cell;
        // Whoever has just left the zone still sees them over its edge.
        if lives(eye) {
            self.cell = eye;
        }
        let is_near = (0..2).all(|i| (eye[i] - self.cell[i]).abs() <= 1);
        if let Some(v) = voices {
            let eye = looks.sight.eye.from(WorldPos::new(self.cell, Vec3::ZERO));
            let dice = || js_sys::Math::random() as f32;
            let due = calls.go((eye, looks.sight.turn), actors.talk().is_some(), looks.dt, dice);
            // Whoever isn't here by now isn't heard this time.
            *call = due.filter(|c| v.has(&c.sound)).or(call.take());
        }
        let mut lost = None;
        if let Some(painter) = &mut r.bodies {
            if is_near && lives(self.cell) {
                actors.step(life, self.cell, &looks, reach, |sound| voice_of(voices, sound));
                if let Some(v) = voices && v.is_free() {
                    // Whoever may be spoken to goes first.
                    actors.wants(life, |sound| v.want(sound));
                    if let Some(sound) = calls.soon() {
                        v.want(sound);
                    }
                }
                let cell = self.cell;
                let light = |at| world.light_at(WorldPos::new(cell, at));
                actors.show(life, &looks, light, !p.low && !self.phone, &mut painter.scene);
                if let Some(c) = actors.comes() {
                    let brought = painter.bring(&r.pools, c.shape, c.seat);
                    actors.came(c, brought.is_ok());
                    lost = brought.err().map(|why| format!("a shape in {zone}: {why}"));
                }
            } else {
                actors.stop();
                painter.scene.clear();
            }
            painter.write(&r.pools);
        }
        wrong.or(hoarse).or(lost)
    }

    /// The next step towards having whatever lives in the zone one is in.
    fn come(
        &mut self,
        r: &mut Renderer,
        p: &Params,
        world: &World,
        looks: Watch,
        is_due: bool,
    ) -> Option<String> {
        let zone = world.name_at(looks.sight.eye.cell).unwrap_or_default();
        let has_failed = self.failed.iter().any(|n| n == zone);
        let has_life = !has_failed && self.zones.iter().any(|z| z.is_for(zone, self.phone));
        // What is on the card already goes on to its end, a few pictures: only then is it known how to free it.
        if matches!(&self.comes, Some((name, Stage::Fetched(_))) if is_left(name, zone, has_life)) {
            self.comes = None;
        }
        if let Some((name, stage)) = &mut self.comes {
            let next = match stage {
                Stage::Fetched(inbox) => {
                    let parts = inbox.borrow_mut().take()?.and_then(|read| {
                        // Two zones' life never lies on the card together.
                        (r.bodies, self.here) = (None, None);
                        // The sun's shadows of others are for computers.
                        Parts::new(&r.gpu, &r.pools, read, !p.low && !self.phone)
                    });
                    parts.map(|p| Some(Stage::Filled(Box::new(p))))
                }
                Stage::Filled(parts) => {
                    if !parts.fill(&r.pools) {
                        return None;
                    }
                    #[cfg(target_arch = "wasm32")]
                    parts.spent().iter().for_each(crate::steps::let_go);
                    let name = std::mem::take(name);
                    if let Some((_, Stage::Filled(parts))) = self.comes.take() {
                        let made = later(BodyPainter::new(*parts));
                        self.comes = Some((name, Stage::Made(made)));
                    }
                    return None;
                }
                Stage::Made(inbox) => inbox.borrow_mut().take()?.map(|painter| {
                    let speaks = self.zones.iter().any(|z| z.zone == *name && z.speaks);
                    self.here = Some(Here {
                        // The Mac app shows only the text.
                        voices: (speaks && cfg!(target_arch = "wasm32"))
                            .then(|| Voices::new(p.beside(name, "wsvoice"))),
                        calls: Calls::new(self.callers.iter().filter(|c| c.zone == *name).cloned().collect()),
                        call: None,
                        heard: Default::default(),
                        zone: name.clone(),
                        life: painter.life.clone(),
                        actors: Actors::new(&painter.life, self.phone).seated(painter.seats().map(Seats::new)),
                    });
                    self.new_look = true;
                    r.bodies = Some(painter);
                    None
                }),
            };
            return match next {
                Ok(Some(next)) => {
                    *stage = next;
                    None
                }
                Ok(None) => {
                    self.comes = None;
                    None
                }
                Err(why) => {
                    let why = format!("nobody lives in {name}: {why}");
                    self.failed.push(std::mem::take(name));
                    self.comes = None;
                    Some(why)
                }
            };
        }
        let is_here = self.here.as_ref().is_some_and(|h| h.zone == zone);
        if is_due && !is_here && has_life {
            let phone = self.phone;
            let url = if phone { p.beside(zone, "wslite") } else { p.beside(zone, "wslife") };
            #[cfg(target_arch = "wasm32")]
            let hand = (!phone).then(|| world.hands_on());
            let read = later(async move {
                // For a moment it takes far more room than it keeps, so a loader opens it, if one can.
                #[cfg(target_arch = "wasm32")]
                if let Some(hand) = hand
                    && let Some(read) = crate::opens::opened(crate::hero::fetch_there(&url).await?, hand).await?
                {
                    return Ok(read);
                }
                let file = crate::hero::fetch(&url, false).await?;
                crate::ready::crowd(move || if phone { Read::lite(&file) } else { Read::new(&file) }).await
            });
            self.comes = Some((zone.to_owned(), Stage::Fetched(read)));
        }
        None
    }

    /// Somebody talks with the player, so E is for the next line.
    pub fn talks(&self) -> bool {
        self.here.as_ref().is_some_and(|h| h.actors.talk().is_some())
    }

    /// What was pressed. `with`: E, at that one.
    pub fn hear(&mut self, with: Option<usize>, presses: [i32; 3], dt: f32) {
        let new: [bool; 3] = std::array::from_fn(|n| presses[n] != self.presses[n]);
        self.presses = presses;
        let Some(Here { life, actors, voices, .. }) = &mut self.here else {
            return;
        };
        match with {
            _ if new[1] => actors.stop(),
            _ if new[2] => actors.press(life, Some(presses[2] as u32 & 15)),
            _ if new[0] && actors.talk().is_some() => actors.press(life, None),
            Some(with) => actors.speak(life, with),
            None => {}
        }
        actors.follow(life, dt, |sound| voice_of(voices, sound));
    }

    /// A line that the page will want: what is said now, what comes after it, or what the one says whom E would be
    /// pressed at.
    pub fn sounds(&mut self, near: Option<What>) -> Option<Line> {
        let Here { life, actors, voices, heard, .. } = self.here.as_mut()?;
        let voices = voices.as_mut()?;
        let (talk, now) = (actors.talk(), voices.came());
        if *heard == (talk, near, now) {
            return None;
        }
        let could = match near {
            Some(What::Talk(n)) if talk.is_none() => actors.first(life, n as usize),
            _ => None,
        };
        for t in talk.into_iter().flat_map(|t| actors.soon(life, t)).chain(could) {
            if let Some(line) = voices.line(Actors::sound(life, t)) {
                return Some(line);
            }
        }
        *heard = (talk, near, now);
        None
    }

    /// The call that is due, and its recording, if the page hasn't got that one yet.
    pub fn calls(&mut self) -> Option<(Call, Option<Line>)> {
        let Here { voices, call, .. } = self.here.as_mut()?;
        let call = call.take()?;
        let line = voices.as_mut()?.line(&call.sound);
        Some((call, line))
    }

    /// What the page has to show from now on, if that has changed: the look of this zone's talks, one name and value
    /// in each line; or who speaks and what they say. Nothing in it: the talk is over. Then `talk_voice`, two words that may
    /// be there: `none`, the net has kept the voice of this line, and `waits`, a press waits for the next. Ask until there
    /// is nothing more.
    pub fn says(&mut self) -> Option<(&'static str, String)> {
        let Some(Here { life, actors, voices, .. }) = &self.here else {
            // They went in the middle of a word.
            return self.told.take().map(|_| ("talk", String::new()));
        };
        if std::mem::take(&mut self.new_look) {
            return Some(("talk_look", life.theme.clone()));
        }
        let talk = actors.talk();
        if talk == self.told {
            let none = talk.is_some_and(|t| voice_of(voices, Actors::sound(life, t)) != Voice::Ready);
            let now = [none, talk.is_some() && actors.holds()];
            if now == self.told_voice {
                return None;
            }
            self.told_voice = now;
            let words = ["none", "waits"].into_iter().zip(now).filter(|w| w.1).map(|w| w.0);
            return Some(("talk_voice", words.collect::<Vec<_>>().join(" ")));
        }
        (self.told, self.told_voice) = (talk, [false; 2]);
        let text = talk.map_or(String::new(), |t| {
            let a = &life.actors[t.with];
            let line = t.line + 1;
            let page = ::actors::talk::page(life, a.talk, t.page);
            let (mut answers, mut asks) = (String::new(), 0);
            for n in (0..).map_while(|n| actors.answer(life, t, n)) {
                let own = &life.answers[(page.first_answer + n) as usize];
                answers += &format!("{n} {}\n", life.word(own.says));
                asks += 1;
            }
            // The page only asks whether it is the last.
            let many = line + u32::from(asks > 0 || actors.next(life, t, None).is_some());
            let (says, sound) = (life.word(page.says), life.word(page.sound));
            let (name, role) = match life.word(page.by) {
                "" => (life.word(a.name), life.word(a.role)),
                by => (by, ""),
            };
            // How many answers there are, and then each in a line of its own, before what is said.
            format!("{name}\n{role}\n{line} {many} {sound} {asks}\n{answers}{says}")
        });
        Some(("talk", text))
    }
}
