//! Pages without a picture: each walks, pushes, and talks with a room over a line that takes its time.
#![allow(dead_code, reason = "each test file uses some of it")]

#[path = "../../../physics/examples/zone/mod.rs"]
pub mod zone;

use format::solid::SLOT;
use glam::{Quat, Vec3};
use net::{Deck, Hello, Mine, News, Packed, State, Things, Yard};
use server::room::Room;
use server::wire::{Gone, Wire};
use server::yards::Yards;
use std::collections::VecDeque;
use std::rc::Rc;
use std::sync::{Arc, Mutex};
use touch::{Ask, Body, EYES, Lie, Near, Pusher, TALL, Told, Touch, Tumble, Walker, Wish};
use zone::Zone;

/// Where a page of a made-up zone stands.
const HERE: [Near; 1] = [Near {
    zone: 3,
    at: Vec3::ZERO,
}];

#[derive(Clone, Default)]
pub struct End(pub Arc<Mutex<[VecDeque<Vec<u8>>; 2]>>);
impl Wire for End {
    fn hear(&mut self, into: &mut [u8]) -> Result<Option<usize>, Gone> {
        let said = self.0.lock().unwrap()[0].pop_front();
        Ok(said.map(|m| {
            into[..m.len()].copy_from_slice(&m);
            m.len()
        }))
    }
    fn is_free(&mut self) -> Result<bool, Gone> {
        Ok(true)
    }
    fn send(&mut self, write: &mut dyn FnMut(&mut [u8]) -> usize) -> Result<(), Gone> {
        let mut b = vec![0; net::News::MOST_BYTES];
        let len = write(&mut b);
        b.truncate(len);
        self.0.lock().unwrap()[1].push_back(b);
        Ok(())
    }
}

pub const FRAME: f64 = 1000.0 / 120.0;

pub struct Page {
    pub near: [Near; 1],
    pub cell: [i32; 2],
    /// A real zone's shapes come from here as they are needed.
    pub shapes: Option<Rc<Zone>>,
    pub touch: Touch,
    pub tumble: Tumble,
    pub who: Walker,
    pub yard: Option<Yard>,
    pub end: End,
    /// Milliseconds each way, and what is on it: when it comes, and what.
    pub takes: f64,
    lines: [VecDeque<(f64, Vec<u8>)>; 2],
    pub bytes: usize,
    /// `Mine::heard`: without it the server takes the line for a stuck one, and says little.
    pub heard: u16,
    /// The most metres that any thing went in one picture.
    pub leapt: f32,
    last: Vec<(usize, Vec3)>,
    /// `Mine::begun`, and what carries them.
    pub begun: u8,
    pub deck: Option<Deck>,
    /// It sees what has a smaller x than this.
    pub sees: Option<f32>,
}

impl Page {
    pub fn open(room: &mut Room, touch: Touch, at: Vec3, ms: f64, takes: f64) -> Page {
        let end = End::default();
        end.0.lock().unwrap()[0].push_back(Hello::OURS.write().to_vec());
        room.enter(Box::new(end.clone()), ms as u32);
        Page {
            near: HERE,
            cell: [0, 0],
            shapes: None,
            touch,
            tumble: Tumble::new(),
            who: Walker::new(at + Vec3::Y * EYES, Vec3::ZERO),
            yard: None,
            end,
            takes,
            lines: Default::default(),
            bytes: 0,
            heard: 0,
            leapt: 0.0,
            last: Vec::new(),
            begun: 0,
            deck: None,
            sees: None,
        }
    }
    /// From here on another server decides.
    pub fn joins(&mut self, room: &mut Room, ms: f64) {
        let end = End::default();
        end.0.lock().unwrap()[0].push_back(Hello::OURS.write().to_vec());
        room.enter(Box::new(end.clone()), ms as u32);
        (self.end, self.lines) = (end, Default::default());
        (self.yard, self.heard) = (None, 0);
        self.tumble.new_server();
    }
    pub fn draw(&mut self, ms: f64, says: bool, way: Vec3) {
        {
            let mut end = self.end.0.lock().unwrap();
            let came: Vec<_> = end[1].drain(..).collect();
            self.lines[1].extend(came.into_iter().map(|m| (ms + self.takes, m)));
            while self.lines[0].front().is_some_and(|m| m.0 <= ms) {
                end[0].extend(self.lines[0].pop_front().map(|m| m.1));
            }
        }
        while self.lines[1].front().is_some_and(|m| m.0 <= ms) {
            let m = self.lines[1].pop_front().unwrap().1;
            self.hear_news(&m);
            // What it hears of the cells beside its own isn't looked at here.
            if let Some(things) = Things::read(&m).filter(|t| t.cell == self.cell) {
                self.bytes += m.len();
                if self.yard.is_none() && !things.is_all {
                    assert!(self.begun > 0);
                    continue;
                }
                self.yard.get_or_insert_default().hear(&things, ms, ms);
            }
        }
        let dt = (FRAME / 1000.0) as f32;
        self.touch.set_time(ms / 1000.0);
        self.load();
        self.who.go(
            &self.touch,
            &self.near,
            Wish {
                way,
                ..Default::default()
            },
            dt,
        );
        // What carries them, as `Me::deck` says it.
        let on = self.who.rides_on().map(|on| on.number() as u16);
        if let Some(number) = on {
            let deck = self
                .touch
                .deck(self.near[0].zone, number.into())
                .expect("a deck");
            let feet = deck.turn.inverse() * (self.who.feet() - deck.pos);
            self.deck = Some(Deck {
                number,
                feet: feet.to_array(),
                turn: 0.0,
            });
        } else if self.deck.is_some_and(|d| d.number != 4) {
            self.deck = None;
        }
        let who = Pusher {
            on,
            ..Pusher::new(self.who.feet(), way * 4.0, &Body::capsule(0.3, TALL))
        };
        if let Some(yard) = &self.yard {
            let lies = |l: net::Lies| Lie {
                on: l.on.map(u16::from),
                at: l.at.into(),
                turn: Quat::from_array(l.turn),
            };
            let told = yard.seen(ms).map(|s| Told {
                thing: s.number,
                late: Some(lies(s.late)),
                last: Some(lies(s.last)),
                moves: s.moves,
            });
            self.tumble.follow(
                &mut self.touch,
                self.near[0].zone,
                told,
                yard.yours(),
                ms,
                dt,
                &|at, _| self.sees.is_some_and(|x| at.x < x),
            );
        }
        self.tumble
            .step(&mut self.touch, &self.near, &[who], None, dt);
        let now: Vec<_> = self
            .tumble
            .all_shown(&self.touch)
            .map(|s| (s.thing, s.at))
            .collect();
        for (thing, at) in &now {
            if let Some((_, was)) = self.last.iter().find(|l| l.0 == *thing) {
                self.leapt = self.leapt.max(at.distance(*was));
            }
        }
        self.last = now;
        if says {
            let state = State {
                cell: self.cell,
                feet: self.who.feet().to_array(),
                velocity: (way * 4.0).to_array(),
                on_ground: true,
                deck: self.deck,
                ..State::default()
            };
            let goes = (self.tumble.counts()[0] > 0).then_some([who.going.x, who.going.z]);
            let mine = Mine {
                watches: false,
                heard: self.heard,
                time: ms as u32,
                state,
                goes,
                begun: self.begun,
            };
            let mut b = [0; Mine::MOST_BYTES];
            let len = mine.write(&mut b);
            assert!(len <= Mine::MOST_BYTES && Packed::MOST > 0);
            self.lines[0].push_back((ms + self.takes, b[..len].to_vec()));
        }
    }
    /// What is solid round them, at once.
    fn load(&mut self) {
        let Some(zone) = &self.shapes else { return };
        let (at, mut asks) = (self.who.feet(), [Ask::Tables { zone: 0 }; 16]);
        loop {
            let mut n = self.touch.plan_tables(&self.near, at, &mut asks);
            n += self
                .touch
                .plan_here(&self.near, at, 5.0, 6.0, &mut asks[n..]);
            if n == 0 {
                return;
            }
            for ask in &asks[..n] {
                match *ask {
                    Ask::Tables { zone: z } => self.touch.put_tables(z, zone.tables()),
                    Ask::Page { zone: z, page } => {
                        let mut to = Box::new([0; SLOT]);
                        let stored = &zone.pages[page as usize];
                        let made = zone.solid().unpack(page as usize, stored, &mut to);
                        self.touch.put_page(z, page, made.ok().map(|()| &to[..]));
                    }
                }
            }
        }
    }
    pub fn hear_news(&mut self, m: &[u8]) {
        if let Some(news) = News::read(m) {
            self.heard = news.time as u16;
        }
    }
    /// Where a thing lies: its place, or nothing if it stands at home.
    pub fn at(&self, thing: usize) -> Option<Vec3> {
        self.last.iter().find(|l| l.0 == thing).map(|l| l.1)
    }
}

pub struct World {
    pub room: Room,
    pub pages: Vec<Page>,
    frame: u32,
    pub ticked: u32,
}
impl World {
    pub fn of(yards: Yards) -> World {
        let mut room = Room::new();
        room.yards = Some(yards);
        World {
            room,
            pages: Vec::new(),
            frame: 0,
            ticked: 0,
        }
    }
    pub fn ms(&self) -> f64 {
        f64::from(self.frame) * FRAME
    }
    pub fn go(&mut self, secs: f32, ways: &[Vec3], mut each: impl FnMut(f64, &World)) {
        for _ in 0..(secs * 120.0) as u32 {
            self.frame += 1;
            let ms = self.ms();
            while f64::from(self.ticked) * 50.0 <= ms {
                self.room.go(self.ticked * 50 + 1);
                self.ticked += 1;
            }
            for (i, p) in self.pages.iter_mut().enumerate() {
                // Each at another moment of the tick.
                let says = (self.frame + i as u32 * 2) % 6 == 3;
                p.draw(ms, says, ways.get(i).copied().unwrap_or(Vec3::ZERO));
            }
            each(ms, self);
        }
    }
}
