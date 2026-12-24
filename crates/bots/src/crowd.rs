//! A moment of all bots: what each sees of the others, what it does, and the crates that they push.

use crate::bot::{Bot, GREETS, Now};
use crate::crates::Yards;
use crate::data::World;
use crate::day::Places;
use crate::finder::{Answer, Finder};
use crate::line::Talk;
use client::camera::WorldPos;
use client::others::Other;
use glam::Vec3;
use std::sync::Arc;
use touch::Touch;

/// Milliseconds between two looks at who is near.
const LOOKS: f64 = 400.0;
/// Metres from whoever looks on beyond which a bot glides, and within which it walks again.
const FAR: [f32; 2] = [170.0, 140.0];

pub struct Crowd {
    pub world: Arc<World>,
    pub finder: Finder,
    pub touch: Touch,
    pub bots: Vec<Bot>,
    pub places: Places,
    /// What they say of themselves.
    pub log: Vec<String>,
    yards: Yards,
    /// Whom each of them sees, and when it looks again.
    others: Vec<(Vec<(u32, Vec3)>, f64)>,
    answers: Vec<(usize, Answer)>,
    /// People who aren't bots, and which bot knows of them.
    people: Vec<(usize, WorldPos)>,
}

impl Crowd {
    /// `people` of them, with the numbers from 0 on, who keep at most so many pages of solid shapes.
    pub fn new(
        world: Arc<World>,
        finder: Finder,
        places: Places,
        people: usize,
        pages: usize,
    ) -> Crowd {
        let mut touch = world.touch(true);
        touch.at_most(pages);
        Crowd {
            bots: (0..people).map(|n| Bot::new(n, &world)).collect(),
            others: vec![Default::default(); people],
            world,
            finder,
            touch,
            places,
            log: Vec::new(),
            yards: Yards::default(),
            answers: Vec::new(),
            people: Vec::new(),
        }
    }

    /// One more, or the same one anew.
    pub fn put(&mut self, bot: Bot) {
        let n = bot.number;
        match self.bots.iter_mut().find(|b| b.number == n) {
            Some(b) => *b = bot,
            None => self.bots.push(bot),
        }
        if self.others.len() <= n {
            self.others.resize_with(n + 1, Default::default);
        }
        self.others[n] = Default::default();
    }

    /// From where somebody looks on: whoever is far from there needs no ground.
    pub fn seen_from(&mut self, eyes: Option<WorldPos>) {
        for b in &mut self.bots {
            let at = WorldPos::new(b.body.cell, b.body.feet());
            let most = FAR[usize::from(b.body.is_far)];
            b.body.is_far = eyes.is_none_or(|e| at.from(e).length() > most);
        }
    }

    /// `talks`: of each bot, in the order of `bots`. `now` in milliseconds, `dt` in seconds.
    pub fn go(&mut self, talks: &mut [&mut Talk], now: f64, dt: f32) {
        let Crowd {
            world,
            finder,
            touch,
            bots,
            places,
            log,
            yards,
            others,
            answers,
            people,
        } = self;
        // They all have the same clock, so whatever moves is where everybody has it.
        let clock = talks.iter().find_map(|t| t.people.time(now));
        touch.set_time(clock.unwrap_or(now / 1000.0));
        answers.extend(finder.answers.try_iter());
        for (bot, talk) in bots.iter().zip(talks.iter_mut()) {
            let (others, looks_at) = &mut others[bot.number];
            if now >= *looks_at {
                *looks_at = now + LOOKS;
                let me = WorldPos::new(bot.body.cell, bot.body.feet());
                let decks = |cell: [i32; 2], number: u16| {
                    touch.deck(world.kind(cell)? as u32, number as usize)
                };
                let all = talk.people.others(now, &decks).iter();
                people.retain(|p| p.0 != bot.number);
                let is_person = |o: &&Other| o.name.is_none_or(|n| !n.is_a_bots());
                people.extend(all.clone().filter(is_person).map(|o| (bot.number, o.at)));
                let all = all.filter(|p| !p.empty).map(|p| (p.id, p.at.from(me)));
                *others = all.filter(|o| o.1.length() < GREETS).collect();
                others.sort_by(|a, b| a.1.length_squared().total_cmp(&b.1.length_squared()));
            }
        }
        let seen_by: Vec<WorldPos> = people.iter().map(|p| p.1).collect();
        // Whoever goes over into another cell meanwhile has had its moment.
        let were: Vec<[i32; 2]> = bots.iter().map(|b| b.body.cell).collect();
        let mut cells = were.clone();
        cells.sort_unstable();
        cells.dedup();
        yards.keep(&cells);
        let dt = dt.min(crate::body::MOST);
        for cell in cells {
            let mut here: Vec<(usize, &mut Bot)> = bots
                .iter_mut()
                .enumerate()
                .filter(|b| were[b.0] == cell)
                .collect();
            let crates = yards.places(world, touch, cell);
            yards.with(world, touch, cell, |touch| {
                for (_, bot) in &mut here {
                    let mut n = Now {
                        world,
                        touch: &mut *touch,
                        finder,
                        time: now / 1000.0,
                        clock,
                        others: &others[bot.number].0,
                        crates: &crates,
                        people: &seen_by,
                        places,
                        log,
                    };
                    while let Some(k) = answers.iter().position(|a| a.0 == bot.number) {
                        let (_, answer) = answers.remove(k);
                        bot.hear(answer, &mut n);
                    }
                    bot.go(&mut n, dt);
                }
            });
            // Of those here the one who pushes has the server's answer to that.
            let speaks = here.iter().position(|b| b.1.body.goes.is_some());
            let speaks = here.get(speaks.unwrap_or(0)).map(|b| b.0);
            let told = speaks.and_then(|i| talks[i].people.yards(now));
            let mut here: Vec<&mut Bot> = here.into_iter().map(|b| b.1).collect();
            here.retain(|b| b.body.cell == cell && !b.body.glides());
            yards.go(world, touch, cell, &mut here, told, now, dt);
        }
        // Of those who have left meanwhile.
        answers.clear();
    }
}
