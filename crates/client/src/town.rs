//! The people who live in a zone: where each of them is, how fine they are drawn, and who is spoken to. Where they are
//! follows from the world's clock, so everybody sees them at the same place and no server has to say it. Only whom one
//! talks to waits for a moment, on this page alone, and then catches up.

use crate::camera::WorldPos;
use crate::crowd::Sight;
use crate::reach::{Reach, TALKS, What};
use folk::{Folk, LEVELS, Moment, Now, Rounds, mix};
use glam::Vec3;
use gpu::crowd::{ASKED, Share};
use gpu::folk::{Draw, ROWS, Scene, Stands};

/// Nobody is drawn: the level after all others.
const GONE: usize = LEVELS;
/// Metres up to which each level but the last is wanted, as one sees with the usual lens.
const OUT: [f32; LEVELS - 1] = [4.5, 9.0, 17.0];
/// The same for who has only two different ones: a near one of many triangles, and a far one.
const OUT_OF_TWO: f32 = 14.0;
/// Whoever has a level keeps it a little longer: metres as a part more.
const STAYS: f32 = 1.08;
/// Seconds in which one level grows over into the next.
const GROWS: f32 = 0.25;
/// Smaller than so many pixels nobody is drawn.
const PIXELS: f32 = 2.0;
/// Metres from head to foot of a grown body, and those round one that must be out of the picture.
const TALL: f32 = 1.75;
const ROUND: f32 = 1.6;
/// Metres at which the spots under the feet begin to go, and at which they are gone.
const SPOTS: [f32; 2] = [70.0, 110.0];
/// The usual lens: half of what it sees, up and down, one metre ahead.
const LENS: f32 = 0.5774;
/// Metres at which somebody with a name turns to whoever comes, and at which a talk is over.
const TURNS_TO: f32 = 6.0;
const LEAVES: f32 = 4.5;
/// How fast they turn, and go over into talking, in parts of the way that is left a second.
const EASE: f32 = 5.0;
/// Whoever was held up goes so much faster than the clock until they are where they should be.
const HURRIES: f64 = 0.35;
/// Metres over the soles at which the hint stands, and over which one looks at them.
const HINT: f32 = 2.0;
const EYES: f32 = 1.6;

#[derive(Clone, Copy, Debug)]
struct One {
    level: usize,
    /// The level that comes, and how much of it is there.
    next: Option<(usize, f32)>,
    /// The light of the ground under them is known.
    lit: bool,
    now: Now,
    /// Seconds that they are behind the clock.
    late: f64,
    /// Radians that they have turned from where they would look, and how much they talk or listen.
    turned: f32,
    talks: f32,
    from_eye: Vec3,
    /// Metres from the eye with the usual lens.
    off: f32,
}

/// A talk that goes on.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Talk {
    pub with: usize,
    pub line: usize,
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
pub struct Town {
    rounds: Rounds,
    all: Vec<One>,
    order: Vec<u16>,
    moments: Vec<Moment>,
    talk: Option<Talk>,
    /// Whose light is next, and whether it is looked for in this frame.
    turn: usize,
    looks: bool,
}

/// The same angle, at most half a turn from none.
fn short(angle: f32) -> f32 {
    use std::f32::consts::{PI, TAU};
    (angle + PI).rem_euclid(TAU) - PI
}

impl Town {
    pub fn new(folk: &Folk) -> Self {
        let many = folk.people.len();
        let nowhere = Now {
            at: Vec3::ZERO,
            yaw: 0.0,
            does: 0,
            did: None,
            walks: false,
            inside: false,
        };
        let one = One {
            level: GONE,
            next: None,
            lit: false,
            now: nowhere,
            late: 0.0,
            turned: 0.0,
            talks: 0.0,
            from_eye: Vec3::ZERO,
            off: 0.0,
        };
        Self {
            rounds: Rounds::new(folk),
            all: vec![one; many],
            order: Vec::with_capacity(many),
            moments: Vec::with_capacity(8),
            talk: None,
            turn: 0,
            looks: false,
        }
    }

    pub fn talk(&self) -> Option<Talk> {
        self.talk
    }
    /// E was pressed at somebody: they say their first line.
    pub fn speak(&mut self, folk: &Folk, with: usize) {
        let has = folk.people.get(with).is_some_and(|p| !p.lines.is_empty());
        self.talk = has.then_some(Talk { with, line: 0 });
    }
    /// The next line, or it is over.
    pub fn go_on(&mut self, folk: &Folk) {
        self.talk = self.talk.and_then(|t| {
            let line = t.line + 1;
            let more = line < folk.people[t.with].lines.len();
            more.then_some(Talk { line, ..t })
        });
    }
    pub fn stop(&mut self) {
        self.talk = None;
    }

    /// Where everybody is now, and who can be spoken to. `cell` is the one that they live in.
    pub fn step(&mut self, folk: &Folk, cell: [i32; 2], l: &Watch, reach: &mut Reach) {
        let half = (l.sight.fov_y / 2.0).tan();
        let part = 1.0 - (-l.dt * EASE).exp();
        self.order.clear();
        for (i, one) in self.all.iter_mut().enumerate() {
            let person = &folk.people[i];
            let spoken_to = self.talk.is_some_and(|t| t.with == i);
            if spoken_to {
                one.late += l.dt as f64;
            } else if one.level == GONE && one.next.is_none() {
                // Nobody sees them jump.
                one.late = 0.0;
            } else {
                one.late = (one.late - l.dt as f64 * HURRIES).max(0.0);
            }
            one.now = self.rounds.at(folk, i, l.clock - one.late);
            let at = WorldPos::new(cell, one.now.at);
            one.from_eye = at.from(l.sight.eye);
            one.off = one.from_eye.length().max(0.1) * half / LENS;
            let to_player = l.eyes.map(|e| e.from(at)).filter(|to| to.y.abs() < 3.0);
            let far = to_player.map_or(f32::MAX, |to| to.with_y(0.0).length());
            if spoken_to && far > LEAVES {
                self.talk = None;
            }
            let stands = !one.now.walks && !person.name.is_empty() && far < TURNS_TO;
            let wanted = match to_player {
                Some(to) if spoken_to || stands => short(to.x.atan2(to.z) - one.now.yaw),
                _ => 0.0,
            };
            one.turned = short(one.turned + short(wanted - one.turned) * part);
            one.talks += (spoken_to as u8 as f32 - one.talks) * part;
            if !spoken_to && one.talks < 0.01 {
                one.talks = 0.0;
            }
            let can = self.talk.is_none() && !one.now.inside;
            if can && !person.lines.is_empty() {
                let tall = folk.figures[person.figure].tall;
                let over = |metres: f32| at.moved(Vec3::Y * metres * tall);
                reach.offer(What::Talk(i as u32), TALKS, over(EYES), over(HINT));
            }
            self.order.push(i as u16);
        }
        let all = &self.all;
        let off = |i: u16| all[i as usize].off;
        self.order
            .sort_unstable_by(|&a, &b| off(a).total_cmp(&off(b)));
    }

    /// Everybody who can be seen comes into the picture. `space` is the light of their cell.
    pub fn show(&mut self, folk: &Folk, l: &Watch, space: u32, scene: &mut Scene) {
        scene.clear();
        let cone = l.sight.cone();
        let half = (l.sight.fov_y / 2.0).tan();
        let pixels = l.sight.size[1] as f32 * TALL / (2.0 * LENS) * (LENS / half).min(1.0);
        self.looks = !self.looks;
        let mut asked = 0;
        for rank in 0..self.order.len() {
            let i = self.order[rank] as usize;
            let (one, person) = (&mut self.all[i], &folk.people[i]);
            let figure = &folk.figures[person.figure];
            let two = figure.levels[0] == figure.levels[1];
            let to = match one.now.inside {
                true => GONE,
                false => level_for(one.level, one.off, pixels / one.off, two, rank),
            };
            one.grow(to, l.dt);
            if !cone.sees(one.from_eye + Vec3::Y * 0.9, ROUND) || one.is_gone() {
                continue;
            }
            self.moments.clear();
            // Whoever goes must have their feet where their way is, also if they are late.
            let at = |does: u32| {
                let of = &folk.moves[does as usize];
                let late = if of.speed > 0.0 { one.late } else { 0.0 };
                (of, l.clock - late + own_time(i))
            };
            let mut add = |does: u32, weight: f32| {
                let (of, time) = at(does);
                mix(of, time, weight, &mut self.moments);
            };
            let was = one.now.did.map_or(0.0, |d| d.1);
            add(one.now.does, (1.0 - was) * (1.0 - one.talks));
            if let Some((did, part)) = one.now.did {
                add(did, part * (1.0 - one.talks));
            }
            add(person.talks, one.talks);
            let row = scene.add(&Stands {
                figure: person.figure,
                tall: figure.tall,
                feet: one.now.at,
                from_camera: one.from_eye,
                yaw: one.now.yaw + one.turned,
                space,
                moments: &self.moments,
            });
            let Some(row) = row else { break };
            for (level, share) in one.shares() {
                if level != GONE {
                    let (figure, level) = (person.figure as u32, level as u32);
                    scene.draw(row, i as u32, Draw { figure, level }, share);
                }
            }
            let dark = 1.0 - ((one.off - SPOTS[0]) / (SPOTS[1] - SPOTS[0])).clamp(0.0, 1.0);
            if dark > 0.0 {
                scene.spot(row, i as u32, dark * one.there());
            }
            // Everybody whose light isn't known yet, and then in turns.
            let ask = !one.lit || (self.looks && i / ASKED == self.turn);
            if ask && asked < ASKED && scene.ask(row, i as u32, !one.lit) {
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

/// Not everybody begins with the same foot, or breathes at the same time.
fn own_time(i: usize) -> f64 {
    let mixed = (i as u32 + 1).wrapping_mul(0x9e37_79b9);
    (mixed >> 16) as f64 / 65536.0 * 40.0
}

/// The level for somebody so far away, with so many nearer than them.
fn level_for(now: usize, off: f32, pixels: f32, two: bool, rank: usize) -> usize {
    let more = |stays: bool| if stays { STAYS } else { 1.0 };
    if rank >= ROWS || pixels * more(now != GONE) < PIXELS {
        return GONE;
    }
    if two {
        let near = off < OUT_OF_TWO * more(now < LEVELS / 2);
        return if near { 0 } else { LEVELS - 1 };
    }
    let fits = |l: &usize| off < OUT[*l] * more(now <= *l);
    (0..OUT.len()).find(fits).unwrap_or(OUT.len())
}

impl One {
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

#[cfg(test)]
mod tests {
    use super::*;
    use folk::{Figure, List, Move, Person, Stop};
    use glam::Quat;

    const CELL: [i32; 2] = [2, 5];

    fn person(stops: std::ops::Range<usize>, lines: usize) -> Person {
        Person {
            id: String::new(),
            name: "Somebody".into(),
            role: String::new(),
            figure: 0,
            stops,
            ahead: 0.0,
            talks: 2,
            waits: 2,
            lines: vec!["Good day.".into(); lines],
            child: false,
        }
    }
    /// Somebody who stands, somebody who goes to and fro, and somebody without a word.
    fn folk() -> Folk {
        let act = |first, speed| Move {
            name: String::new(),
            first,
            many: 4,
            loops: true,
            seconds: 1.0,
            speed,
        };
        let stop = |x: f32, z: f32, seconds, does, walks| Stop {
            at: Vec3::new(x, 0.0, z),
            yaw: 0.0,
            seconds,
            does,
            walks,
            inside: false,
        };
        let list = |many| List {
            base: 0,
            first: 0,
            many,
        };
        Folk {
            zone: String::new(),
            bones: 1,
            low: Vec3::ZERO,
            size: Vec3::ONE,
            figures: vec![Figure {
                levels: [list(12), list(9), list(6), list(3)],
                tall: 1.0,
            }],
            moves: vec![act(0, 0.0), act(4, 1.0), act(8, 0.0)],
            stops: vec![
                stop(0.0, -2.0, 1.0, 0, false),
                stop(20.0, 0.0, 10.0, 1, true),
                stop(30.0, 0.0, 10.0, 1, true),
                stop(0.0, 2.0, 1.0, 0, false),
            ],
            people: vec![person(0..1, 2), person(1..3, 1), person(3..4, 0)],
            theme: Vec::new(),
            corners: 0..0,
            indexes: 0..0,
            looks: 0..0,
            moments: 0..0,
            pictures: Vec::new(),
        }
    }
    fn looks(at: Vec3, clock: f64) -> Watch {
        let eye = WorldPos::new(CELL, at);
        Watch {
            sight: Sight {
                eye,
                turn: Quat::IDENTITY,
                fov_y: 1.0472,
                size: [1600, 1000],
                follows: Vec3::ZERO,
            },
            eyes: Some(eye),
            clock,
            dt: 1.0 / 60.0,
        }
    }
    struct Stage {
        folk: Folk,
        town: Town,
        reach: Reach,
        scene: Scene,
        clock: f64,
    }
    impl Stage {
        fn new() -> Self {
            let folk = folk();
            Self {
                town: Town::new(&folk),
                folk,
                reach: Reach::new(0, false),
                scene: Scene::default(),
                clock: 0.0,
            }
        }
        fn frames(&mut self, many: usize, at: Vec3) {
            for _ in 0..many {
                self.clock += 1.0 / 60.0;
                let l = looks(at, self.clock);
                self.reach.begin(l.sight.eye, Vec3::NEG_Z, true);
                self.town.step(&self.folk, CELL, &l, &mut self.reach);
                self.reach.choose(0);
                self.town.show(&self.folk, &l, 0, &mut self.scene);
            }
        }
    }
    const EYE: Vec3 = Vec3::new(0.0, 1.6, 0.0);

    #[test]
    fn whoever_is_in_front_can_be_spoken_to_until_all_is_said() {
        let mut s = Stage::new();
        s.frames(1, EYE);
        assert_eq!(s.reach.number(), 1);
        s.town.speak(&s.folk, 0);
        s.frames(30, EYE);
        assert_eq!(s.town.talk(), Some(Talk { with: 0, line: 0 }));
        // One doesn't talk to two at once.
        assert_eq!(s.reach.number(), 0);
        s.town.go_on(&s.folk);
        assert_eq!(s.town.talk().unwrap().line, 1);
        s.town.go_on(&s.folk);
        assert_eq!(s.town.talk(), None);
        // Who has nothing to say isn't asked.
        s.town.speak(&s.folk, 2);
        assert_eq!(s.town.talk(), None);
    }
    #[test]
    fn walking_away_ends_it() {
        let mut s = Stage::new();
        s.town.speak(&s.folk, 0);
        s.frames(1, EYE + Vec3::Z * 2.0);
        assert!(s.town.talk().is_some());
        s.frames(1, EYE + Vec3::Z * 2.7);
        assert_eq!(s.town.talk(), None);
    }
    #[test]
    fn whoever_was_held_up_walks_on_from_there_and_catches_up() {
        let mut s = Stage::new();
        let beside = Vec3::new(21.0, 1.6, 2.0);
        s.frames(60, beside);
        s.town.speak(&s.folk, 1);
        let there = s.town.all[1].now.at;
        s.frames(180, beside);
        assert!(s.town.all[1].now.at.distance(there) < 0.02);
        assert!((s.town.all[1].late - 3.0).abs() < 0.02);
        s.town.stop();
        let mut last = s.town.all[1].now.at;
        for _ in 0..600 {
            s.frames(1, beside);
            let now = s.town.all[1].now.at;
            assert!(now.distance(last) < 1.4 / 60.0);
            last = now;
        }
        assert_eq!(s.town.all[1].late, 0.0);
        let clock = s.town.rounds.at(&s.folk, 1, s.clock);
        assert_eq!(clock.at, last);
    }
    #[test]
    fn nobody_pops_in_or_changes_at_once() {
        let mut s = Stage::new();
        s.frames(1, EYE);
        assert!(s.town.all[0].there() < 0.01);
        let mut last = 0.0;
        for _ in 0..40 {
            s.frames(1, EYE);
            let there = s.town.all[0].there();
            assert!(there - last < 0.08);
            last = there;
        }
        assert_eq!((last, s.town.all[0].level), (1.0, 0));
        // Two levels at most, and both together are the whole body.
        for z in 0..200 {
            s.frames(1, EYE + Vec3::Z * z as f32 * 0.1);
            let [a, b] = s.town.all[0].shares();
            assert!(b.0 == GONE && a.1 == Share::ALL || a.1.to == b.1.from && b.1.to == 1.0);
        }
        assert_eq!(s.town.all[0].level, 3);
    }
    #[test]
    fn a_level_is_kept_a_little_longer() {
        assert_eq!(level_for(0, 4.6, 99.0, false, 0), 0);
        assert_eq!(level_for(1, 4.6, 99.0, false, 0), 1);
        assert_eq!(level_for(3, 13.0, 99.0, true, 0), 0);
        assert_eq!(level_for(0, 16.0, 99.0, true, 0), 3);
        assert_eq!(level_for(3, 700.0, 1.9, false, 0), 3);
        assert_eq!(level_for(GONE, 700.0, 1.9, false, 0), GONE);
        assert_eq!(level_for(0, 1.0, 99.0, false, ROWS), GONE);
    }
    #[test]
    fn they_turn_to_whoever_comes_near() {
        let mut s = Stage::new();
        // They look to +z, and the player stands to the right of that.
        s.frames(240, Vec3::new(3.0, 1.6, -2.0));
        let turned = s.town.all[0].turned;
        assert!(
            (turned - std::f32::consts::FRAC_PI_2).abs() < 0.05,
            "{turned}"
        );
        s.frames(240, Vec3::new(9.0, 1.6, -2.0));
        assert!(s.town.all[0].turned.abs() < 0.05);
    }
}
