//! Two pages and the server's room, with a line that takes its time: do all have the same crates?

extern crate touch as physics;
#[path = "../../physics/tests/made/mod.rs"]
mod made;

use format::{ClipKey, Mover};
use glam::{Quat, Vec3};
use made::{HERE, Tri, block, land};
use net::{Deck, Hello, Mine, News, Packed, State, Things, VERSION, Yard};
use server::room::Room;
use server::wire::{Gone, Wire};
use server::yards::Yards;
use std::collections::VecDeque;
use std::sync::{Arc, Mutex};
use touch::{Body, Carries, EYES, Lie, Loose, Pusher, TALL, Told, Touch, Tumble, Walker, Wish};

/// A crate, two on top of each other, and barrels in a row.
fn island(barrels: usize) -> (Touch, usize) {
    let mut text = String::from("loose 1\nbox crate 0.4 0.4 0.4 0 0.4 0 40\n");
    let mut all: Vec<Tri> = block(Vec3::new(-60., -2., -60.), Vec3::new(60., 0., 60.));
    let mut put = |text: &mut String, x: f32, y: f32, z: f32, wide: f32, high: f32| {
        *text += &format!("at {x} {y} {z} 0 0 0 1 1\n");
        let half = Vec3::new(wide, 0.0, wide);
        all.extend(block(
            Vec3::new(x, y, z) - half,
            Vec3::new(x, y + high, z) + half,
        ));
    };
    for (x, y) in [(-3.0, 0.0), (3.0, 0.0), (3.0, 0.8)] {
        put(&mut text, x, y, 0.0, 0.4, 0.8);
    }
    text += "drum barrel 0.38 0.45 0 0.45 0 30\n";
    for i in 0..barrels {
        put(&mut text, i as f32 * 1.6 - 20.0, 0.0, 10.0, 0.38, 0.9);
    }
    let mut touch = land(&all, false);
    touch.put_loose(HERE[0].zone, Loose::read(&text).expect("a list"));
    touch.put_carries(HERE[0].zone, lift());
    (touch, 3 + barrels)
}

/// A deck beside the first crate, as high as the ground. For its first 12 s it stands, and goes up 24 m in the next 8.
fn lift() -> Carries {
    let from = Vec3::new(-6.0, 0.0, 0.0);
    let key = |time: f32, y: f32| ClipKey {
        time,
        pos: (from + Vec3::Y * y).to_array(),
        rot: [0.0, 0.0, 0.0, 1.0],
    };
    let keys = [
        key(0.0, 0.0),
        key(0.3, 0.0),
        key(0.5, 24.0),
        key(0.7, 24.0),
        key(1.0, 0.0),
    ];
    let mover = Mover {
        parent: -1,
        period: 40.0,
        key_count: keys.len() as u32,
        ..Default::default()
    };
    let shape = block(Vec3::new(-2.0, -0.3, -2.0), Vec3::new(2.0, 0.0, 2.0));
    let mut points = String::new();
    let mut faces = String::new();
    for (i, p) in shape.iter().flatten().enumerate() {
        points += &format!(" {} {} {}", p.x * 100.0, p.y * 100.0, p.z * 100.0);
        faces += &format!(" {i}");
    }
    let text = format!("carries 1\nmover lift 40 -6 0 0\npoints{points}\nfaces metal 1{faces}\n");
    let mut all = Carries::read(&text).expect("a list");
    assert!(all.tie(&[mover], &keys).is_empty());
    all
}

#[derive(Clone, Default)]
struct End(Arc<Mutex<[VecDeque<Vec<u8>>; 2]>>);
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

const FRAME: f64 = 1000.0 / 120.0;

struct Page {
    touch: Touch,
    tumble: Tumble,
    who: Walker,
    yard: Option<Yard>,
    end: End,
    /// Milliseconds each way, and what is on it: when it comes, and what.
    takes: f64,
    lines: [VecDeque<(f64, Vec<u8>)>; 2],
    bytes: usize,
    /// `Mine::heard`: without it the server takes the line for a stuck one, and says little.
    heard: u16,
    /// The most metres that any thing went in one picture.
    leapt: f32,
    last: Vec<(usize, Vec3)>,
    /// `Mine::begun`, and what carries them.
    begun: u8,
    deck: Option<Deck>,
}

impl Page {
    fn open(room: &mut Room, at: Vec3, ms: f64, takes: f64) -> Page {
        let end = End::default();
        end.0.lock().unwrap()[0].push_back(Hello { version: VERSION }.write().to_vec());
        room.enter(Box::new(end.clone()), ms as u32);
        Page {
            touch: island(0).0,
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
        }
    }
    fn draw(&mut self, ms: f64, says: bool, way: Vec3) {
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
            if let Some(things) = Things::read(&m) {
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
        self.who.go(
            &self.touch,
            &HERE,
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
                .deck(HERE[0].zone, number.into())
                .expect("a deck");
            let feet = deck.turn.inverse() * (self.who.feet() - deck.pos);
            self.deck = Some(Deck {
                number,
                feet: feet.to_array(),
                turn: 0.0,
            });
        } else if self.deck.is_some_and(|d| d.number == 0) {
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
            self.tumble
                .follow(&mut self.touch, HERE[0].zone, told, yard.yours(), ms, dt);
        }
        self.tumble.step(&mut self.touch, &HERE, &[who], None, dt);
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
    fn hear_news(&mut self, m: &[u8]) {
        if let Some(news) = News::read(m) {
            self.heard = news.time as u16;
        }
    }
    /// Where a thing lies: its place, or nothing if it stands at home.
    fn at(&self, thing: usize) -> Option<Vec3> {
        self.last.iter().find(|l| l.0 == thing).map(|l| l.1)
    }
}

struct World {
    room: Room,
    pages: Vec<Page>,
    frame: u32,
    ticked: u32,
}
impl World {
    fn new(takes: &[(f32, f32, f64)]) -> World {
        let mut room = Room::new();
        room.yards = Some(Yards::made(island(0).0, HERE[0].zone, 9));
        let pages = takes
            .iter()
            .map(|&(x, z, t)| Page::open(&mut room, Vec3::new(x, 0.0, z), 0.0, t));
        let pages = pages.collect();
        World {
            room,
            pages,
            frame: 0,
            ticked: 0,
        }
    }
    fn ms(&self) -> f64 {
        f64::from(self.frame) * FRAME
    }
    fn go(&mut self, secs: f32, ways: &[Vec3], mut each: impl FnMut(f64, &World)) {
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

const HOME: Vec3 = Vec3::new(-3.0, 0.0, 0.0);

#[test]
fn who_pushes_sees_it_at_once_and_all_find_it_at_the_same_place() {
    let mut w = World::new(&[(-1.2, 0.0, 40.0), (-6.0, 6.0, 5.0)]);
    w.go(1.0, &[], |_, _| {});
    let gone = |p: &Page| p.at(0).map_or(0.0, |at| at.distance(HOME));
    let (mut touched, mut first, mut apart) = (None, [None; 2], 0.0f32);
    w.go(2.5, &[Vec3::NEG_X], |ms, w| {
        if w.pages[0].who.feet().x < HOME.x + 0.4 + 0.3 + 0.06 && touched.is_none() {
            touched = Some(ms);
        }
        for (first, p) in first.iter_mut().zip(&w.pages) {
            if gone(p) > 0.02 && first.is_none() {
                *first = Some(ms);
            }
        }
        if let Some((a, b)) = w.pages[0].at(0).zip(w.pages[1].at(0)) {
            apart = apart.max(a.distance(b));
        }
    });
    let from = touched.expect("nobody got there");
    let waits = first.map(|f| f.expect("it doesn't move") - from);
    let pushed = gone(&w.pages[0]);
    w.go(3.0, &[], |_, _| {});
    let [a, b] = [0, 1].map(|i| w.pages[i].at(0).expect("the crate"));
    println!(
        "pushed {pushed:.2} m; it moves {waits:.0?} ms after the touch for oneself and another; at most {apart:.2} m apart on the way, {:.4} at rest; leaps {:.3?} m in a picture",
        a.distance(b),
        [w.pages[0].leapt, w.pages[1].leapt],
    );
    assert!(waits[0] < 60.0 && waits[1] < 600.0 && pushed > 2.0);
    assert!(a.distance(b) < 0.005, "{a} {b}");
    // The board does 40 m/s, a crate never more than 5: 4 cm in a picture, and what is mended on top.
    assert!(w.pages.iter().all(|p| p.leapt < 0.08));

    // Whoever comes later finds it there, and who pushes nothing costs nothing.
    let (steps, bytes) = (w.room.yards.as_ref().unwrap().stats, w.pages[1].bytes);
    w.pages[0].who = Walker::new(Vec3::new(20.0, EYES, 20.0), Vec3::ZERO);
    let ms = w.ms();
    let late = Page::open(&mut w.room, Vec3::new(8.0, 0.0, 8.0), ms, 20.0);
    w.pages.push(late);
    w.go(2.0, &[], |_, _| {});
    let c = w.pages[2].at(0).expect("the crate");
    assert!(c.distance(b) < 0.005, "{c} {b}");
    let mid = w.room.yards.as_ref().unwrap().stats;
    w.go(5.0, &[], |_, _| {});
    let end = w.room.yards.as_ref().unwrap().stats;
    assert!(mid.steps - steps.steps < 60, "{mid:?}");
    assert_eq!((end.steps, end.bytes_out), (mid.steps, mid.bytes_out));
    assert_eq!(w.pages[1].bytes, bytes);
}

#[test]
fn from_a_moving_deck_one_pushes_for_everybody() {
    let mut w = World::new(&[(-1.2, 0.0, 40.0), (-6.0, 6.0, 5.0)]);
    w.pages[0].deck = Some(Deck {
        number: 4,
        feet: [1.0, 0.0, 2.0],
        turn: 0.5,
    });
    w.go(1.0, &[], |_, _| {});
    w.go(2.5, &[Vec3::NEG_X], |_, _| {});
    w.go(3.0, &[], |_, _| {});
    let [a, b] = [0, 1].map(|i| w.pages[i].at(0).expect("the crate"));
    assert!(a.distance(HOME) > 2.0 && a.distance(b) < 0.005, "{a} {b}");
}

#[test]
fn a_crate_on_a_lift_goes_up_for_everybody() {
    let mut w = World::new(&[(-1.2, 0.0, 40.0), (-9.0, 6.0, 5.0)]);
    let lift = |w: &World, i: usize| {
        w.pages[i]
            .touch
            .deck(HERE[0].zone, 0)
            .expect("the lift")
            .pos
    };
    w.go(1.0, &[], |_, _| {});
    w.go(1.9, &[Vec3::NEG_X], |_, _| {});
    w.go(6.0, &[], |_, _| {});
    let [a, b] = [0, 1].map(|i| w.pages[i].at(0).expect("the crate"));
    println!(
        "before the lift goes: {a} and {b}, who pushed: {}",
        w.pages[0].who.feet()
    );
    assert!(
        (-7.8..-4.4).contains(&a.x) && a.distance(b) < 0.005,
        "{a} {b}"
    );
    let (mut apart, bytes) = (0.0f32, w.pages[1].bytes);
    let on_it = a - lift(&w, 0);
    // Whoever pushed it stands on the deck with it.
    w.pages[0].who = Walker::new(a + Vec3::X * 0.9 + Vec3::Y * EYES, Vec3::ZERO);
    w.go(7.0, &[], |_, w| {
        for i in 0..2 {
            if let Some(at) = w.pages[i].at(0) {
                apart = apart.max((at - lift(w, i)).distance(on_it));
            }
        }
    });
    let [a, b] = [0, 1].map(|i| w.pages[i].at(0).expect("the crate"));
    println!(
        "on the way up: {a} and {b}, at most {apart:.4} m off its place, {} bytes",
        w.pages[1].bytes - bytes
    );
    assert!(a.y > 6.0 && apart < 0.01, "{a} {b} {apart}");
    // Then they push it about on the way, and both have it at the same place on the deck.
    w.go(0.4, &[Vec3::NEG_X], |_, _| {});
    w.go(4.0, &[], |_, _| {});
    let [a, b] = [0, 1].map(|i| w.pages[i].at(0).expect("the crate") - lift(&w, i));
    println!(
        "pushed on the way from {on_it} to {a} and {b}, leaps {:.3}",
        w.pages[1].leapt
    );
    assert!(
        a.distance(b) < 0.005 && on_it.x - a.x > 0.2 && a.y.abs() < 0.05,
        "{a} {b}"
    );
    // Who comes later finds it up there, though nothing has moved on the deck.
    let ms = w.ms();
    let late = Page::open(&mut w.room, Vec3::new(8.0, 0.0, 8.0), ms, 20.0);
    w.pages.push(late);
    w.go(1.0, &[], |_, _| {});
    let c = w.pages[2].at(0).expect("the crate") - lift(&w, 2);
    assert!(c.distance(b) < 0.005 && lift(&w, 2).y > 23.0, "{c} {b}");
}

#[test]
fn a_page_that_slept_finds_the_crates_where_they_lie_and_follows_them_again() {
    let mut w = World::new(&[(-1.2, 0.0, 40.0), (-6.0, 6.0, 5.0)]);
    w.go(1.0, &[], |_, _| {});
    w.go(1.0, &[Vec3::NEG_X], |_, _| {});
    // In the middle of a push it forgets everything, as `People::begin` does.
    (w.pages[1].yard, w.pages[1].begun) = (None, 1);
    w.go(1.5, &[Vec3::NEG_X], |_, _| {});
    w.go(3.0, &[], |_, _| {});
    let [a, b] = [0, 1].map(|i| w.pages[i].at(0).expect("the crate"));
    assert!(a.distance(HOME) > 2.0 && a.distance(b) < 0.005, "{a} {b}");
}

#[test]
fn two_who_push_the_same_crate_agree_in_the_end() {
    let mut w = World::new(&[(-1.2, 0.0, 40.0), (-4.8, 0.15, 60.0)]);
    w.go(1.0, &[], |_, _| {});
    w.go(3.0, &[Vec3::NEG_X, Vec3::X], |_, _| {});
    w.go(4.0, &[], |_, _| {});
    let [a, b] = [0, 1].map(|i| w.pages[i].at(0).expect("the crate"));
    println!(
        "two against each other: {a} and {b}, leaps {:.3?}",
        [w.pages[0].leapt, w.pages[1].leapt]
    );
    assert!(a.distance(b) < 0.005);
    // One topples the pile, from the other side of the island.
    w.pages[1].who = Walker::new(Vec3::new(1.2, EYES, 0.0), Vec3::ZERO);
    w.go(0.5, &[], |_, _| {});
    w.go(2.5, &[Vec3::ZERO, Vec3::X], |_, _| {});
    w.go(4.0, &[], |_, _| {});
    for thing in 1..3 {
        let [a, b] = [0, 1].map(|i| w.pages[i].at(thing).expect("the pile"));
        assert!(a.distance(b) < 0.005, "{thing}: {a} {b}");
    }
}

#[test]
fn it_goes_home_once_nobody_was_near_for_five_minutes() {
    let mut w = World::new(&[(-1.2, 0.0, 10.0)]);
    w.go(1.0, &[], |_, _| {});
    w.go(2.0, &[Vec3::NEG_X], |_, _| {});
    w.go(2.0, &[], |_, _| {});
    let lies = w.pages[0].at(0).expect("the crate");
    // Far off, in the same cell. Nobody has to draw that.
    let state = |x: f32| State {
        feet: [x, 0.0, 200.0],
        on_ground: true,
        ..State::default()
    };
    let mut time = w.ticked * 50;
    let mut wait = |w: &mut World, secs: u32| {
        let mut told = Vec::new();
        for _ in 0..secs * 20 {
            time += 50;
            let mine = Mine {
                watches: false,
                heard: w.pages[0].heard,
                time,
                state: state(0.0),
                goes: None,
                begun: 0,
            };
            let mut b = [0; Mine::MOST_BYTES];
            let len = mine.write(&mut b);
            w.pages[0].end.0.lock().unwrap()[0].push_back(b[..len].to_vec());
            w.room.go(time);
            let came = std::mem::take(&mut w.pages[0].end.0.lock().unwrap()[1]);
            came.iter().for_each(|m| w.pages[0].hear_news(m));
            told.extend(came);
        }
        told.iter()
            .filter_map(|m| Things::read(m).map(|t| (t.is_all, t.list().count())))
            .next_back()
    };
    assert_eq!(wait(&mut w, 280), None);
    assert!(lies.distance(HOME) > 1.0 && w.room.yards.as_ref().unwrap().stats.yards == 1);
    assert_eq!(wait(&mut w, 60), Some((true, 0)));
    assert_eq!(w.room.yards.as_ref().unwrap().stats.yards, 0);
}

#[test]
fn what_a_hundred_moving_crates_cost() {
    // Four cells with 26 barrels each, and in each somebody walks along the row again and again.
    let mut yards = Yards::made(island(26).0, HERE[0].zone, 9);
    let mut now = 0;
    for _ in 0..20 {
        for t in 0..160u32 {
            now += 50;
            let x = |t: f32| -23.0 + t * 0.3;
            let who = (0..4u16).map(|i| {
                let at = |t: f32| [x(t), 0.0, 9.6 + 0.2 * f32::from(i)];
                let walk = server::yards::Walks {
                    cell: [i32::from(i) - 2, 1],
                    from: at(t as f32),
                    to: at(t as f32 + 1.0),
                    goes: [12.0, 0.0],
                    rides: true,
                    deck: None,
                };
                (i, walk)
            });
            yards.go(now, who);
        }
    }
    let s = yards.stats;
    assert!(s.moved > 5000 && s.held == 0, "{s:?}");
    println!(
        "{} steps of a cell with {:.1} moving each: {:.4} ms a step for each that moves, so {:.2} ms in a tick of 50 ms for 100 of them; the longest tick of a cell {:.2} ms",
        s.steps,
        s.moved as f64 / s.steps as f64,
        s.work * 1000.0 / s.moved as f64,
        s.work * 1000.0 / s.moved as f64 * 300.0,
        s.longest * 1000.0
    );
}
