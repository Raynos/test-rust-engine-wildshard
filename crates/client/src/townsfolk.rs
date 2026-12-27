//! Gets the people of a zone to the card and has them talk. `world.folk` beside the world names the zones that have a
//! file of people, a line for each, and `name.wsfolk` is that file: it comes when one is in the zone and nothing
//! nearer is waited for. One zone's people are here at a time.

use std::cell::RefCell;
use std::rc::Rc;

use folk::Folk;
use gpu::folk::{FolkPainter, Parts, Read};
use gpu::renderer::Renderer;
use wasm_bindgen_futures::spawn_local;

use crate::params::Params;
use crate::reach::Reach;
use crate::town::{Talk, Town, Watch};
use crate::winds::Coming;
use crate::world::World;

type Inbox<T> = Rc<RefCell<Option<Result<T, String>>>>;

struct Here {
    zone: String,
    folk: Rc<Folk>,
    town: Town,
}

/// How far a zone's people have come.
enum Stage {
    Fetched(Inbox<Read>),
    Filled(Box<Parts>),
    Made(Inbox<FolkPainter>),
}

pub struct Townsfolk {
    /// False: nobody is wanted.
    on: bool,
    list: Coming<Vec<String>>,
    zones: Vec<String>,
    /// Those whose file can't be had.
    failed: Vec<String>,
    comes: Option<(String, Stage)>,
    /// Whose people are here, and where they were last seen.
    here: Option<Here>,
    cell: [i32; 2],
    /// Presses of E and Esc.
    presses: [i32; 2],
    /// What the page was last told, and that it doesn't know the look of this zone's talks yet.
    told: Option<Talk>,
    new_look: bool,
}

/// Does it over some frames, and puts there what came of it.
fn later<T: 'static>(job: impl Future<Output = Result<T, String>> + 'static) -> Inbox<T> {
    let inbox = Inbox::default();
    let there = inbox.clone();
    spawn_local(async move {
        let done = job.await;
        *there.borrow_mut() = Some(done);
    });
    inbox
}

impl Townsfolk {
    pub fn new(on: bool, presses: [i32; 2]) -> Self {
        let read = |text: &str| {
            Ok(text
                .lines()
                .map(|l| l.trim().to_owned())
                .filter(|l| !l.is_empty())
                .collect())
        };
        Self {
            on,
            list: Coming::new("folk", read),
            zones: Vec::new(),
            failed: Vec::new(),
            comes: None,
            here: None,
            cell: [0; 2],
            presses,
            told: None,
            new_look: false,
        }
    }

    /// The card was lost, and all that was on it.
    pub fn new_card(&mut self) {
        (self.comes, self.here) = (None, None);
    }

    /// Before each picture. `calm`: nothing nearer is waited for. Returns what went wrong, once.
    pub fn go(
        &mut self,
        r: &mut Renderer,
        p: &Params,
        world: &World,
        looks: Watch,
        calm: bool,
        reach: &mut Reach,
    ) -> Option<String> {
        if !self.on {
            return None;
        }
        if calm && let Some(Ok(zones)) = self.list.come(p) {
            self.zones = zones;
        }
        let wrong = self.come(r, p, world, looks, calm);
        let Some(Here { zone, folk, town }) = &mut self.here else {
            return wrong;
        };
        let lives = |cell| world.name_at(cell).is_some_and(|n| n == zone);
        let eye = looks.sight.eye.cell;
        // Whoever has just left the zone still sees them over its edge.
        if lives(eye) {
            self.cell = eye;
        }
        let is_near = (0..2).all(|i| (eye[i] - self.cell[i]).abs() <= 1);
        if let Some(painter) = &mut r.folk {
            if is_near && lives(self.cell) {
                town.step(folk, self.cell, &looks, reach);
                let space = world.light_at(self.cell).0;
                town.show(folk, &looks, space, &mut painter.scene);
            } else {
                town.stop();
                painter.scene.clear();
            }
            painter.write(&r.pools);
        }
        wrong
    }

    /// The next step towards having the people of the zone one is in.
    fn come(
        &mut self,
        r: &mut Renderer,
        p: &Params,
        world: &World,
        looks: Watch,
        calm: bool,
    ) -> Option<String> {
        let zone = world.name_at(looks.sight.eye.cell).unwrap_or_default();
        if let Some((name, stage)) = &mut self.comes {
            let next = match stage {
                Stage::Fetched(inbox) => {
                    let parts = inbox.borrow_mut().take()?.and_then(|read| {
                        // Two zones' people never lie on the card together.
                        (r.folk, self.here) = (None, None);
                        Parts::new(&r.gpu, &r.pools, read)
                    });
                    parts.map(|p| Some(Stage::Filled(Box::new(p))))
                }
                Stage::Filled(parts) => {
                    if !parts.fill(&r.pools) {
                        return None;
                    }
                    let name = std::mem::take(name);
                    if let Some((_, Stage::Filled(parts))) = self.comes.take() {
                        let made = later(FolkPainter::new(*parts));
                        self.comes = Some((name, Stage::Made(made)));
                    }
                    return None;
                }
                Stage::Made(inbox) => inbox.borrow_mut().take()?.map(|painter| {
                    self.here = Some(Here {
                        zone: name.clone(),
                        folk: painter.folk.clone(),
                        town: Town::new(&painter.folk),
                    });
                    self.new_look = true;
                    r.folk = Some(painter);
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
        let is_known = |names: &[String]| names.iter().any(|n| n == zone);
        if calm && !is_here && is_known(&self.zones) && !is_known(&self.failed) {
            let url = p.beside(zone, "wsfolk");
            let read = later(async move {
                let file = crate::hero::fetch(&url, false).await?;
                crate::ready::aside(move || Read::new(file)).await
            });
            self.comes = Some((zone.to_owned(), Stage::Fetched(read)));
        }
        None
    }

    /// What was pressed. `with`: E, at that one.
    pub fn hear(&mut self, with: Option<usize>, uses: i32, hushes: i32) {
        let new = [uses != self.presses[0], hushes != self.presses[1]];
        self.presses = [uses, hushes];
        let Some(Here { folk, town, .. }) = &mut self.here else {
            return;
        };
        match with {
            _ if new[1] => town.stop(),
            _ if new[0] && town.talk().is_some() => town.go_on(folk),
            Some(with) => town.speak(folk, with),
            None => {}
        }
    }

    /// What the page has to show from now on, if that has changed: the look of this zone's talks, one name and value
    /// in each line; or who speaks and what they say. Nothing in it: the talk is over.
    pub fn says(&mut self) -> Option<(&'static str, String)> {
        let Some(Here { folk, town, .. }) = &self.here else {
            // They went in the middle of a word.
            return self.told.take().map(|_| ("talk", String::new()));
        };
        if std::mem::take(&mut self.new_look) {
            let lines = folk
                .theme
                .iter()
                .map(|(name, value)| format!("{name}\t{value}\n"));
            return Some(("talk_look", lines.collect()));
        }
        let talk = town.talk();
        if talk == self.told {
            return None;
        }
        self.told = talk;
        let text = talk.map_or(String::new(), |t| {
            let p = &folk.people[t.with];
            let (line, many) = (t.line + 1, p.lines.len());
            format!("{}\n{}\n{line} {many}\n{}", p.name, p.role, p.lines[t.line].says)
        });
        Some(("talk", text))
    }
}
