//! Brings everybody else to the card: gets their painters there once somebody is in sight, a little in each frame,
//! and then says where they all stand (`crowd.rs`). As long as nobody was ever there, nothing is made.

use std::cell::RefCell;
use std::rc::Rc;

use glam::{Quat, Vec3};
use gpu::crowd::{CrowdPainter, Parts};
use gpu::hero::{DIPS, Part, SEATS, Stand};
use gpu::renderer::Renderer;
use hero::{Pose, Saddle};
use wasm_bindgen_futures::spawn_local;

use crate::crowd::{Herd, Kind, Others, PLACES, Sight};
use crate::feet::Feet;
use crate::hero::{BAKED, EASE, SUN};
use crate::others::Other;
use crate::reused::Reused;
use crate::stable::Stable;
use crate::steeds::{self, Steed};
use hero::MOUNTS;
use crate::under::Moments;
use crate::who::Who;
use crate::world::World;

type Inbox = Rc<RefCell<Option<Result<CrowdPainter, String>>>>;

#[derive(Default)]
pub struct Company {
    people: Others,
    stable: Stable,
    /// Whose mount stands at each place, by kind.
    mounted: [[bool; PLACES]; MOUNTS],
    /// The painter that is on its way, and whose: a seat, or after all of them a kind of mount.
    comes: Option<(usize, Inbox)>,
    /// Whose seat each is, by seat as all that follows, and whether their crowd can't be had.
    seated: [Option<Who>; SEATS],
    failed: [bool; SEATS],
    /// Mounts of this kind can't be had as a crowd.
    no_herd: [bool; MOUNTS],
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

/// Makes a painter over some frames, and puts it there.
fn on_its_way(parts: Result<Parts, String>) -> Inbox {
    let inbox = Inbox::default();
    let there = inbox.clone();
    spawn_local(async move {
        let made = match parts {
            Ok(parts) => CrowdPainter::new(parts).await,
            Err(e) => Err(e),
        };
        *there.borrow_mut() = Some(made);
    });
    inbox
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

    /// The next step towards having a kind's painters. Returns what went wrong or is missing, once.
    fn make(&mut self, r: &mut Renderer) -> Option<String> {
        if let Some((k, inbox)) = &self.comes {
            let (k, news) = (*k, inbox.borrow_mut().take());
            let news = news?;
            self.comes = None;
            match news {
                Ok(painter) => {
                    let heavy = painter.heavy();
                    if k < SEATS {
                        r.crowds[k] = Some(painter);
                    } else {
                        // Unless nobody rides one any more.
                        r.herds[k - SEATS] = Stable::has(r, k - SEATS).then_some(painter);
                    }
                    if heavy.is_some() {
                        return heavy;
                    }
                }
                Err(why) => {
                    if k < SEATS {
                        self.failed[k] = true;
                    } else {
                        self.no_herd[k - SEATS] = true;
                    }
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
            if r.crowds[k].is_none() {
                let other = r.crowds.iter().chain(&r.herds).flatten().next();
                if other.is_none() {
                    self.people.in_the_dark();
                }
                let parts = Parts::new(&r.gpu, &r.pools, hero, steeds::kinds(), other);
                self.comes = Some((k, on_its_way(parts)));
                return None;
            }
            let Some(crowd) = &mut r.crowds[k] else {
                continue;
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
        self.make_herds(r);
        None
    }

    /// The same for the mounts that aren't near, once those that are near are there.
    fn make_herds(&mut self, r: &mut Renderer) {
        let kinds = steeds::kinds();
        r.herds.resize_with(kinds, || None);
        for k in (0..kinds).filter(|&k| !self.no_herd[k]) {
            if !Stable::has(r, k) {
                r.herds[k] = None;
                continue;
            }
            let Some(herd) = &mut r.herds[k] else {
                // It has everybody's light, so somebody's crowd comes first.
                let Some(other) = r.crowds.iter().chain(&r.herds).flatten().next() else {
                    return;
                };
                let parts = Parts::new(&r.gpu, &r.pools, &r.steeds[k][0], kinds, Some(other));
                self.comes = Some((SEATS + k, on_its_way(parts)));
                return;
            };
            if herd.library().is_none() {
                herd.fill(&r.pools);
                return;
            }
        }
    }

    /// Everybody whose moments are there learns how to sit on what is there, before anybody sees them.
    fn teach(r: &mut Renderer) {
        let herds = r.herds.iter().enumerate();
        for (k, _) in herds.filter(|(_, h)| h.as_ref().is_some_and(|h| h.library().is_some())) {
            let mut still = None;
            for crowd in r.crowds.iter_mut().flatten() {
                if crowd.library().is_none_or(|l| l.seated(k)) {
                    continue;
                }
                let mount = r.steeds[k][0].hero();
                let saddle = || Saddle::of(mount, &Pose::idle(mount), Quat::IDENTITY, 0.0, 0.0);
                // What has no saddle is only seen near by.
                let Some(still) = *still.get_or_insert_with(saddle) else {
                    break;
                };
                crowd.seat(&r.pools, k, &still);
            }
        }
    }

    /// Everybody else as they are now, seen from there. `seated`: whose body each seat has. `takes`: seconds in which one body turns into another. Returns
    /// what went wrong, once.
    #[allow(clippy::too_many_arguments)]
    pub fn go(
        &mut self,
        r: &mut Renderer,
        files: &Reused,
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
            return self.stable.go(r, files, others, dt);
        }
        self.sit(seated);
        let wrong = self.make(r).or_else(|| self.stable.go(r, files, others, dt));
        Self::teach(r);
        let ready: [bool; MOUNTS] = std::array::from_fn(|k| Stable::has(r, k));
        let Renderer {
            crowds,
            others: near,
            steeds,
            herds,
            pools,
            ..
        } = r;
        let failed = self.failed;
        let whole = |k: usize| near[k].len() == PLACES && !failed[k];
        // Until everybody knows how to sit on it, a mount is only seen near by.
        let knows = |k: usize| {
            let all = crowds.iter().flatten().filter_map(CrowdPainter::library);
            all.into_iter().all(|l| l.seated(k))
        };
        let known: [bool; MOUNTS] = std::array::from_fn(knows);
        let mut herd = herds.iter_mut();
        let mut herds: [Option<Herd>; MOUNTS] = std::array::from_fn(|k| {
            let own = herd.next().and_then(Option::as_mut).filter(|_| known[k]);
            let far = own.and_then(CrowdPainter::herd);
            Some(Herd {
                hero: steeds.get(k).filter(|_| ready[k])?[0].hero(),
                water: std::array::from_fn(|place| steeds[k].get(place)?.water()),
                far: far.map(|(library, seats, crowd)| (Moments { library, seats }, crowd)),
            })
        });
        // Both bodies of a change stand in the same water.
        let drawn: [Option<f32>; PLACES] =
            std::array::from_fn(|place| near.iter().find_map(|s| s.get(place)?.water()));
        let middle = feet.middle();
        let sea = |o: &Other, place: usize| {
            let up = feet.under_water(o.at.from(middle))?;
            Some(drawn[place]? - o.at.pos.y - up)
        };
        let mut k = 0..;
        let mut kinds = crowds.each_mut().map(|crowd| {
            let k = k.next()?;
            kind(seated[k]?, crowd.as_mut().filter(|_| whole(k))?)
        });
        self.people.go(
            others,
            sight,
            &mut kinds,
            &mut herds,
            |cell| world.hero_of(cell),
            |at| world.light_at(at).0,
            sea,
            |cell| feet.wind_of(world.kind_at(cell)?),
            dt,
            takes,
        );
        for crowd in crowds.iter_mut().chain(&mut r.herds).flatten() {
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
        let cone = sight.cone();
        people.nearest(sight.eye, |place, k, n| {
            let new = !stood.iter().any(|s| s[place] == n.id);
            let (space, to_sun) = world.light_at(n.at);
            // Whoever comes back into the picture is as new here.
            if !cone.sees_near(n.from_camera, to_sun, n.round) {
                return;
            }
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
                lifted: n.lifted,
                part: n.part,
                other: true,
            };
            if let Some(painter) = near[k].get_mut(place) {
                painter.stand(pools, Some(at), |hero, bones| {
                    n.player.matrices(hero, bones)
                });
            }
        });
        let mut here = [[false; PLACES]; MOUNTS];
        people.mounts(|place, m| {
            let Some(painter) = steeds.get_mut(m.kind).and_then(|s| s.get_mut(place)) else {
                return;
            };
            let (space, to_sun) = world.light_at(m.at);
            if !cone.sees_near(m.at.from(sight.eye), to_sun, m.round) {
                return;
            }
            here[m.kind][place] = true;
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
                // What floats is over water too, and between two waves that is below it.
                board: if m.floats { DIPS } else { 0.0 },
                lifted: m.lifted,
                part: Part::ALL,
                other: true,
            };
            let clears = Steed::numbered(m.kind).map_or(0.0, |s| s.clears);
            painter.clear(sight.follows, clears);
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
