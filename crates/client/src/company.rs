//! Brings everybody else to the card: gets their painters there once somebody is in sight, a little in each frame,
//! and then says where they all stand (`crowd.rs`). As long as nobody was ever there, nothing is made.

use std::cell::RefCell;
use std::rc::Rc;

use glam::Vec3;
use gpu::crowd::{CrowdPainter, Parts};
use gpu::hero::{DIPS, Part, SEATS, Stand};
use gpu::renderer::Renderer;
use wasm_bindgen_futures::spawn_local;

use crate::crowd::{Kind, Others, PLACES, Sight};
use crate::feet::Feet;
use crate::hero::{BAKED, EASE, SUN};
use crate::others::Other;
use crate::stable::Stable;
use crate::steeds::KINDS;
use crate::who::Who;
use crate::world::World;

type Inbox = Rc<RefCell<Option<Result<CrowdPainter, String>>>>;

#[derive(Default)]
pub struct Company {
    people: Others,
    stable: Stable,
    /// Whose mount stands at each place, by kind.
    mounted: [[bool; PLACES]; KINDS],
    /// The painter that is on its way, and whose.
    comes: Option<(usize, Inbox)>,
    /// Whose seat each is, by seat as all that follows, and whether their crowd can't be had.
    seated: [Option<Who>; SEATS],
    failed: [bool; SEATS],
    /// For each place of the nearest: who stood there in the last frame. 0: nobody.
    stood: [[u32; PLACES]; SEATS],
    /// How much sun gets to each place, and whether anything solid is on the way to it.
    sun: [f32; PLACES],
    lit: [bool; PLACES],
    /// Whose way to the sun is looked at next.
    turn: usize,
}

/// None until all of its moments are on the card.
fn kind(who: Who, painter: &mut CrowdPainter) -> Option<Kind<'_>> {
    let (hero, library, crowd) = painter.parts()?;
    Some(Kind {
        who,
        hero,
        library,
        crowd,
    })
}

impl Company {
    /// The card was lost, and with it all that was on it. Answers from the old one go nowhere.
    pub fn new_card(&mut self) {
        *self = Self::default();
    }

    /// Whoever gave up their seat has taken their painters along.
    fn sit(&mut self, seated: [Option<Who>; SEATS]) {
        for k in (0..SEATS).filter(|&k| seated[k] != self.seated[k]) {
            (self.failed[k], self.stood[k]) = (false, Default::default());
            self.comes.take_if(|(of, _)| *of == k);
        }
        self.seated = seated;
    }

    /// The next step towards having a kind's painters. Returns what went wrong, once.
    fn make(&mut self, r: &mut Renderer) -> Option<String> {
        if let Some((k, inbox)) = &self.comes {
            let (k, news) = (*k, inbox.borrow_mut().take());
            let news = news?;
            self.comes = None;
            match news {
                Ok(painter) => r.crowds[k] = Some(painter),
                Err(why) => {
                    self.failed[k] = true;
                    return Some(format!("no crowd: {why}"));
                }
            }
        }
        let heroes = r.heroes.iter().enumerate();
        for (k, hero) in heroes.filter_map(|(k, hero)| Some((k, hero.as_ref()?))) {
            if self.failed[k] || self.seated[k].is_none() {
                continue;
            }
            // The next one shares the light with the one before, so they come one after the other.
            let light = r.crowds.iter().position(Option::is_some);
            let Some(crowd) = &mut r.crowds[k] else {
                if light.is_none() {
                    self.people.in_the_dark();
                }
                let inbox = Inbox::default();
                self.comes = Some((k, inbox.clone()));
                let other = light.and_then(|i| r.crowds[i].as_ref());
                let parts = Parts::new(&r.gpu, &r.pools, hero, other);
                spawn_local(async move {
                    let made = match parts {
                        Ok(parts) => CrowdPainter::new(parts).await,
                        Err(e) => Err(e),
                    };
                    *inbox.borrow_mut() = Some(made);
                });
                return None;
            };
            if crowd.library().is_none() {
                crowd.fill(&r.pools);
                return None;
            }
            if r.others[k].len() < PLACES {
                match hero.another(&r.gpu, &r.pools) {
                    Ok(painter) => r.others[k].push(painter),
                    Err(why) => {
                        self.failed[k] = true;
                        return Some(format!("no crowd: {why}"));
                    }
                }
                return None;
            }
        }
        None
    }

    /// Everybody else as they are now, seen from there. `seated`: whose body each seat has. `takes`: seconds in which one body turns into another. Returns
    /// what went wrong, once.
    #[allow(clippy::too_many_arguments)]
    pub fn go(
        &mut self,
        r: &mut Renderer,
        seated: [Option<Who>; SEATS],
        others: &[Other],
        sight: Sight,
        world: &World,
        feet: &Feet,
        dt: f32,
        takes: f32,
    ) -> Option<String> {
        if others.is_empty() && self.people.is_empty() {
            // The mounts that nobody rides any more still have to go.
            return self.stable.go(r, others, dt);
        }
        self.sit(seated);
        let wrong = self.make(r).or_else(|| self.stable.go(r, others, dt));
        let ready: [bool; KINDS] = std::array::from_fn(|k| Stable::has(r, k));
        let Renderer {
            crowds,
            others: near,
            steeds,
            pools,
            ..
        } = r;
        let failed = self.failed;
        let whole = |k: usize| near[k].len() == PLACES && !failed[k];
        let mut k = 0..;
        let mut kinds = crowds.each_mut().map(|crowd| {
            let k = k.next()?;
            kind(seated[k]?, crowd.as_mut().filter(|_| whole(k))?)
        });
        self.people.go(
            others,
            sight,
            &mut kinds,
            &std::array::from_fn(|k| Some(steeds.get(k).filter(|_| ready[k])?[0].hero())),
            |cell| world.hero_of(cell),
            |cell| world.light_at(cell).0,
            dt,
            takes,
        );
        for crowd in crowds.iter_mut().flatten() {
            crowd.write(pools);
        }

        let stood = std::mem::take(&mut self.stood);
        let base = feet.middle();
        let ease = 1.0 - (-dt / EASE).exp();
        let Self {
            people,
            stood: stand,
            sun,
            lit,
            turn,
            mounted,
            ..
        } = self;
        people.nearest(sight.eye, |place, k, n| {
            let new = !stood.iter().any(|s| s[place] == n.id);
            let (space, to_sun) = world.light_at(n.at.cell);
            if new || *turn == place {
                let chest = n.at.from(base) + Vec3::Y * 1.2;
                lit[place] = feet.sweep(0.05, chest, to_sun * SUN).is_none();
            }
            let to = lit[place] as u8 as f32;
            // Both bodies of a change have the same sun, so it goes on only for one of them.
            if new {
                sun[place] = to;
            } else if !stand.iter().any(|s| s[place] == n.id) {
                sun[place] += (to - sun[place]) * ease;
            }
            stand[k][place] = n.id;
            let at = Stand {
                feet: n.at.pos,
                from_camera: n.from_camera,
                yaw: n.yaw,
                space,
                light: [sun[place], 1.0],
                follow: if stood[k][place] != n.id {
                    1.0
                } else {
                    1.0 - (-dt / BAKED).exp()
                },
                feet_lit: lit[place],
                to_sun,
                shows: n.shows,
                board: if n.rides { DIPS } else { 0.0 },
                part: n.part,
                other: true,
            };
            if let Some(painter) = near[k].get_mut(place) {
                painter.stand(pools, Some(at), |hero, bones| {
                    n.player.matrices(hero, bones)
                });
            }
        });
        let mut here = [[false; PLACES]; KINDS];
        people.mounts(|place, m| {
            let Some(painter) = steeds.get_mut(m.kind).and_then(|s| s.get_mut(place)) else {
                return;
            };
            here[m.kind][place] = true;
            let (space, to_sun) = world.light_at(m.at.cell);
            let at = Stand {
                feet: m.at.pos,
                from_camera: m.at.from(sight.eye),
                yaw: m.yaw,
                space,
                light: [sun[place], 1.0],
                follow: if mounted[m.kind][place] {
                    1.0 - (-dt / BAKED).exp()
                } else {
                    1.0
                },
                feet_lit: lit[place],
                to_sun,
                shows: m.shows,
                board: 0.0,
                part: Part::ALL,
                other: true,
            };
            painter.stand(pools, Some(at), |hero, bones| {
                m.player.matrices_on(hero, m.tilt, bones)
            });
        });
        for (kind, was) in mounted.iter().enumerate() {
            for place in (0..PLACES).filter(|&p| was[p] && !here[kind][p]) {
                if let Some(painter) = steeds.get_mut(kind).and_then(|s| s.get_mut(place)) {
                    painter.stand(pools, None, |_, _| {});
                }
            }
        }
        *mounted = here;
        *turn = (*turn + 1) % PLACES;
        for k in 0..SEATS {
            for (place, painter) in near[k].iter_mut().enumerate() {
                if stand[k][place] == 0 && stood[k][place] != 0 {
                    painter.stand(pools, None, |_, _| {});
                }
            }
        }
        wrong
    }
}
