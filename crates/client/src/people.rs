//! Oneself and others, between how the engine knows them and how the server is told: see `crates/net`.

use glam::Vec3;
use hero::Ride;
use net::{Company, Mine, News, Person, State, Welcome};

use crate::camera::WorldPos;
use crate::others::Other;
use crate::params::Choice;
use crate::who::Who;

/// Metres a second at which `Ride::speed` is 1.
const FASTEST: f32 = 40.0;
/// Slower than this, in metres a second, the body looks where it did.
const TURNS: f32 = 0.5;

/// Oneself in this frame.
#[derive(Clone, Copy, Debug)]
pub struct Me {
    /// Only looks on, from a camera at `at`. Nobody sees them.
    pub watches: bool,
    /// The soles of the feet, also on a board.
    pub at: WorldPos,
    pub velocity: Vec3,
    /// Where the eyes look, as `Other::yaw` counts.
    pub looks: f32,
    pub on_ground: bool,
    /// On a board: where it looks, how far into a curve, and how deep in the knees.
    pub ride: Option<[f32; 3]>,
    pub choice: Choice,
}

/// Whether a page at this address may look for others at all: only on this computer.
pub fn may_ask(host: &str) -> bool {
    matches!(host, "localhost" | "127.0.0.1")
}

/// What has come from the server.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Said {
    Right,
    /// It speaks another version than this page, so there is nothing more to say.
    OtherVersion,
}

/// Everybody else, and what they are told of oneself. It knows neither the connection nor a clock.
#[derive(Default)]
pub struct People {
    company: Company,
    /// Where one's own body looked last.
    yaw: Option<f32>,
    others: Vec<Other>,
}

impl People {
    /// What came is no longer known in full: from here on only what comes next counts.
    pub fn begin(&mut self) {
        self.company.clear();
    }

    /// A message, and when it came. `cell`: the one that one is in oneself. What can't be read is left out.
    pub fn hear(&mut self, said: &[u8], when: f64, cell: [i32; 2]) -> Said {
        if let Some(news) = News::read(said) {
            self.company.hear(&news, when, cell);
        } else if let Some(welcome) = Welcome::read(said) {
            // The first word of each connection. Whoever was known has another number there.
            self.begin();
            if !welcome.fits() {
                return Said::OtherVersion;
            }
        }
        Said::Right
    }

    /// What the server is told in this frame.
    pub fn say(&mut self, me: &Me, now: f64) -> [u8; Mine::BYTES] {
        Mine {
            watches: me.watches,
            heard: self.company.heard(),
            time: now as u64 as u32,
            state: state(me, &mut self.yaw),
        }
        .write()
    }

    /// Where everybody else is in this frame.
    pub fn others(&mut self, now: f64) -> &[Other] {
        self.others.clear();
        let people = self.company.people(now);
        self.others.extend(people.iter().map(other));
        &self.others
    }
}

/// `yaw`: where the body looked before, and does now.
fn state(me: &Me, yaw: &mut Option<f32>) -> State {
    let [vx, _, vz] = me.velocity.to_array();
    let (body, bank, low) = match me.ride {
        Some([yaw, bank, low]) => (yaw, bank, low),
        None if vx.hypot(vz) > TURNS => (vx.atan2(vz), 0.0, 0.0),
        None => (yaw.unwrap_or(me.looks), 0.0, 0.0),
    };
    *yaw = Some(body);
    State {
        cell: me.at.cell,
        feet: me.at.pos.to_array(),
        velocity: me.velocity.to_array(),
        yaw: body,
        bank,
        low,
        on_ground: me.on_ground,
        rides: me.ride.is_some(),
        choice: match me.choice {
            // They see with their own eyes, and others see them all the same.
            Choice::Nobody | Choice::Zones => 0,
            // Four bits; whoever has no number there looks like the zone's.
            Choice::Always(who) if who.number() < 15 => 1 + who.number() as u8,
            Choice::Always(_) => 0,
        },
    }
}

fn other(p: &Person) -> Other {
    let s = &p.state;
    let velocity = Vec3::from(s.velocity);
    Other {
        id: p.id.0.into(),
        // Somebody whom this page doesn't know yet looks like the zone's.
        choice: (s.choice as usize)
            .checked_sub(1)
            .and_then(Who::nth)
            .map_or(Choice::Zones, Choice::Always),
        at: WorldPos::new(s.cell, Vec3::from(s.feet)),
        velocity,
        yaw: s.yaw,
        on_ground: s.on_ground,
        ride: s.rides.then(|| Ride {
            yaw: s.yaw,
            bank: s.bank,
            speed: (velocity.with_y(0.0).length() / FASTEST).min(1.0),
            low: s.low,
            face: Vec3::Y,
        }),
        shows: p.shows,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use gpu::rows::CELL_METRES;
    use net::{Hello, Id, VERSION};
    use server::room::Room;
    use server::wire::{Gone, Wire};
    use std::collections::VecDeque;
    use std::sync::{Arc, Mutex};

    fn me() -> Me {
        Me {
            watches: false,
            at: WorldPos::new([-3, 7], Vec3::new(280.0, 12.5, -100.0)),
            velocity: Vec3::new(5.0, 0.0, 0.0),
            looks: 1.0,
            on_ground: true,
            ride: None,
            choice: Choice::Always(Who::ROOK),
        }
    }

    /// Through the 16 bytes to another page, whose own cell is `near`.
    fn seen(me: &Me, yaw: &mut Option<f32>, near: [i32; 2]) -> Other {
        let packed = state(me, yaw).pack(Id(9), 0);
        let (id, _, state) = State::unpack(&packed, near);
        other(&Person {
            id,
            state,
            shows: 1.0,
        })
    }

    #[test]
    fn others_see_what_one_does() {
        assert_eq!(net::PITCH, CELL_METRES);
        let mut yaw = None;
        let o = seen(&me(), &mut yaw, [-2, 6]);
        assert!(o.at.from(me().at).length() < 0.02, "{:?}", o.at);
        assert_eq!((o.id, o.choice, o.on_ground), (9, me().choice, true));
        assert!((o.yaw - std::f32::consts::FRAC_PI_2).abs() < 0.01 && o.ride.is_none());
        // Standing still they go on looking there, wherever the camera looks.
        let still = Me {
            velocity: Vec3::ZERO,
            looks: 3.0,
            ..me()
        };
        assert!((seen(&still, &mut yaw, [-3, 7]).yaw - o.yaw).abs() < 0.01);
        assert!((seen(&still, &mut None, [-3, 7]).yaw - 3.0).abs() < 0.01);

        let rides = Me {
            velocity: Vec3::new(0.0, 0.0, 20.0),
            ride: Some([0.5, -0.6, 0.4]),
            choice: Choice::Nobody,
            ..me()
        };
        let o = seen(&rides, &mut yaw, [-3, 7]);
        let r = o.ride.unwrap();
        assert!((r.yaw - 0.5).abs() < 0.01 && (r.bank + 0.6).abs() < 0.04);
        assert!((r.speed - 0.5).abs() < 0.01 && (r.low - 0.4).abs() < 0.17);
        assert_eq!(o.choice, Choice::Zones);
    }

    /// The page's end of a line to the server's room, in memory.
    #[derive(Clone, Default)]
    struct End(Arc<Mutex<Line>>);
    #[derive(Default)]
    struct Line {
        to_room: VecDeque<Vec<u8>>,
        to_page: VecDeque<Vec<u8>>,
        is_cut: bool,
    }
    impl Wire for End {
        fn hear(&mut self, into: &mut [u8]) -> Result<Option<usize>, Gone> {
            let mut l = self.0.lock().unwrap();
            if l.is_cut {
                return Err(Gone);
            }
            let said = l.to_room.pop_front();
            Ok(said.map(|m| {
                into[..m.len()].copy_from_slice(&m);
                m.len()
            }))
        }
        fn is_free(&mut self) -> Result<bool, Gone> {
            Ok(true)
        }
        fn send(&mut self, write: &mut dyn FnMut(&mut [u8]) -> usize) -> Result<(), Gone> {
            let mut b = vec![0; News::MOST_BYTES];
            let len = write(&mut b);
            b.truncate(len);
            self.0.lock().unwrap().to_page.push_back(b);
            Ok(())
        }
    }

    /// A page: its clock began `began` milliseconds before the server's.
    struct Page {
        people: People,
        end: End,
        began: f64,
    }
    impl Page {
        fn new(room: &mut Room, began: f64) -> Page {
            let mut page = Page {
                people: People::default(),
                end: End::default(),
                began,
            };
            page.join(room, 0);
            page
        }
        fn join(&mut self, room: &mut Room, ms: u32) {
            self.end = End::default();
            let hello = Hello { version: VERSION }.write().to_vec();
            self.end.0.lock().unwrap().to_room.push_back(hello);
            room.enter(Box::new(self.end.clone()), ms);
        }
        /// A picture, as `live.rs` does it. `says`: it is time to send, too.
        fn draw(&mut self, ms: u32, me: &Me, says: bool) -> Vec<Other> {
            let now = f64::from(ms) + self.began;
            let mut line = self.end.0.lock().unwrap();
            while let Some(m) = line.to_page.pop_front() {
                assert_eq!(self.people.hear(&m, now, me.at.cell), Said::Right);
            }
            let said = self.people.say(me, now).to_vec();
            if says && !line.is_cut {
                line.to_room.push_back(said);
            }
            self.people.others(now).to_vec()
        }
    }

    /// Two pages and the server for `ms.len()` milliseconds, a picture every 10. `me`: what the first does
    /// then; the second stands and looks. Returns what each sees in each picture.
    fn play(
        room: &mut Room,
        pages: &mut [Page; 2],
        ms: std::ops::Range<u32>,
        me: impl Fn(f32) -> Me,
    ) -> Vec<[Vec<Other>; 2]> {
        let stands = Me {
            at: WorldPos::new([0, 0], Vec3::new(20.0, 1.0, 5.0)),
            velocity: Vec3::ZERO,
            choice: Choice::Zones,
            ..self::me()
        };
        ms.step_by(10)
            .map(|ms| {
                if ms % 50 == 0 {
                    room.go(ms);
                }
                let says = ms % 50 == 20;
                [
                    pages[0].draw(ms, &me(ms as f32 / 1000.0), says),
                    pages[1].draw(ms, &stands, says),
                ]
            })
            .collect()
    }

    /// Straight on along x, over the edge into the next cell.
    fn goes(seconds: f32, speed: f32) -> Me {
        Me {
            at: WorldPos::new([0, 0], Vec3::new(speed * seconds, 1.0, 0.0)),
            velocity: Vec3::X * speed,
            ..me()
        }
    }

    /// In all pictures: one person, on that way, a little late, and each step as long as the last.
    fn runs_smoothly(seen: &[[Vec<Other>; 2]], from: u32, speed: f32) {
        let x = |o: &Other| o.at.from(WorldPos::new([0, 0], Vec3::ZERO)).x;
        for (i, s) in seen.iter().enumerate() {
            let [other] = &s[1][..] else {
                panic!("{} people", s[1].len())
            };
            let now = (from as f32 + i as f32 * 10.0) / 1000.0;
            let late = now - x(other) / speed;
            assert!((0.09..0.36).contains(&late), "{late} s late");
            if let Some(before) = i.checked_sub(1).map(|b| &seen[b][1][0]) {
                let step = x(other) - x(before);
                let due = speed * 0.01;
                assert!((step - due).abs() < 0.25 * due + 0.01, "{step} for {due}");
            }
        }
    }

    #[test]
    fn two_pages_see_each_other_walk_ride_and_change() {
        let mut room = Room::new();
        let mut pages = [Page::new(&mut room, 900.0), Page::new(&mut room, 71_234.5)];
        let walk = |s| goes(s, 5.0);
        play(&mut room, &mut pages, 0..2000, walk);
        let seen = play(&mut room, &mut pages, 2000..6000, walk);
        runs_smoothly(&seen, 2000, 5.0);
        let last = seen.last().unwrap();
        let (first, second) = (&last[1][0], &last[0][0]);
        assert!(first.ride.is_none() && first.on_ground && first.shows == 1.0);
        assert_eq!(first.choice, Choice::Always(Who::ROOK));
        assert_eq!(second.choice, Choice::Zones);
        assert!(second.velocity == Vec3::ZERO && (second.at.pos.x - 20.0).abs() < 0.01);

        // Somebody else from one moment to the next, while they go on.
        let changed = |s| Me {
            choice: Choice::Always(Who::SPIRIT),
            ..walk(s)
        };
        let seen = play(&mut room, &mut pages, 6000..7000, changed);
        runs_smoothly(&seen, 6000, 5.0);
        let spirit = |s: &[Vec<Other>; 2]| s[1][0].choice == Choice::Always(Who::SPIRIT);
        let since = seen.iter().position(spirit).unwrap();
        assert!(since < 40 && seen[since..].iter().all(spirit), "{since}");

        // On the board, from another place, which counts as a leap.
        let ride = |s| Me {
            ride: Some([std::f32::consts::FRAC_PI_2, 0.5, 0.0]),
            ..goes(s, 35.0)
        };
        play(&mut room, &mut pages, 7000..9000, ride);
        let seen = play(&mut room, &mut pages, 9000..13_000, ride);
        runs_smoothly(&seen, 9000, 35.0);
        let on = seen.last().unwrap()[1][0].ride.unwrap();
        assert!((on.speed - 0.875).abs() < 0.01 && (on.bank - 0.5).abs() < 0.04);
        assert_eq!(room.stats.refused, 0);

        // Whoever flies isn't seen, but sees.
        let fly = |s| Me {
            watches: true,
            ..walk(s)
        };
        let seen = play(&mut room, &mut pages, 13_000..15_000, fly);
        let last = seen.last().unwrap();
        assert_eq!([last[0].len(), last[1].len()], [1, 0]);
    }

    #[test]
    fn a_cut_line_heals_and_nobody_is_there_twice() {
        let mut room = Room::new();
        let mut pages = [Page::new(&mut room, 0.0), Page::new(&mut room, 50.0)];
        let walk = |s| goes(s, 5.0);
        play(&mut room, &mut pages, 0..3000, walk);
        pages[0].end.0.lock().unwrap().is_cut = true;
        // Without a word the first stays as they were for a while, and then nobody is there.
        let seen = play(&mut room, &mut pages, 3000..10_000, walk);
        let gone = |p: usize| seen.iter().position(|s| s[p].is_empty()).unwrap() * 10;
        assert!((4000..5500).contains(&gone(0)), "{}", gone(0));
        assert!(gone(1) < 1000, "{}", gone(1));
        pages[0].join(&mut room, 10_000);
        play(&mut room, &mut pages, 10_000..12_000, walk);
        let seen = play(&mut room, &mut pages, 12_000..14_000, walk);
        runs_smoothly(&seen, 12_000, 5.0);
        assert!(seen.iter().all(|s| s[0].len() == 1));
    }

    #[test]
    fn only_a_page_from_this_computer_asks() {
        assert!(may_ask("localhost") && may_ask("127.0.0.1"));
        for host in [
            "",
            "example.org",
            "localhost.example.org",
            "127.0.0.1.example.org",
            "192.168.0.2",
        ] {
            assert!(!may_ask(host), "{host}");
        }
    }

    #[test]
    fn another_version_is_the_end() {
        let mut people = People::default();
        let id = Id(1);
        let ours = Welcome {
            version: VERSION,
            id,
        };
        let theirs = Welcome {
            version: VERSION + 1,
            id,
        };
        assert_eq!(people.hear(&ours.write(), 0.0, [0, 0]), Said::Right);
        assert_eq!(
            people.hear(&theirs.write(), 0.0, [0, 0]),
            Said::OtherVersion
        );
        assert_eq!(people.hear(&[1, 2, 3], 0.0, [0, 0]), Said::Right);
    }
}
