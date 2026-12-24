//! Plays bots against the server on this computer: see `lib.rs`.
//!
//! `bots --port 8200 [--data out] [--world world] [--people 20] [--home 0,0] [--wide 1] [--seconds 0] [--share 0.2]
//! [--key file]`
//!
//! `home` is the cell that they stay round, `wide` how many cells they go from there, and `share` the part of a
//! processor that looking for ways may take. `key` is the file into which the server
//! has written its secret (`server --bot-key file`): without it they have no names. Without `seconds` they stay for good. Each minute it says what they have
//! done and what that cost, and at once where one of them is stuck. Before they come in it looks for the ways between
//! the gates and to all that there is to do, which takes a minute or two.

use bots::bot::{Bot, GREETS, Now, STUCK, Tally};
use bots::crates::Yards;
use bots::data::World;
use bots::day::{Places, Thing};
use bots::finder::Finder;
use client::camera::WorldPos;
use client::people::{People, Said};
use glam::Vec3;
use net::{Ask, Called, Hello, IsBot, Mine, Name, News, TICK_MS, Things, VERSION};
use server::wire::{Gone, WebSocket, Wire};
use std::collections::VecDeque;
use std::io::{Read, Write};
use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const _: () = assert!(Things::MOST_BYTES <= ROOM && News::MOST_BYTES <= ROOM);
const ROOM: usize = 8192;
/// Pages of solid shapes that all bots together keep, at 16 KiB each.
const PAGES: usize = 1000;
/// Milliseconds between two looks at who is near, and before a lost line is tried again.
const LOOKS: f64 = 400.0;
const AGAIN: f64 = 3000.0;
/// Everybody sees by the first word that they aren't people.
const NAMES: [&str; 24] = [
    "Ada", "Birch", "Clover", "Dune", "Ember", "Fern", "Gale", "Hazel", "Iris", "Juniper", "Kelp",
    "Linden", "Moss", "Nettle", "Onyx", "Pebble", "Quill", "Reed", "Sorrel", "Thistle", "Umber",
    "Vesper", "Willow", "Yarrow",
];

struct Options {
    port: u16,
    data: PathBuf,
    world: String,
    people: usize,
    home: [i32; 2],
    wide: i32,
    seconds: f64,
    share: f64,
    key: Option<PathBuf>,
}

fn options(mut args: impl Iterator<Item = String>) -> Result<Options, String> {
    let mut o = Options {
        port: 8200,
        data: "out".into(),
        world: "world".into(),
        people: 20,
        home: [0, 0],
        wide: 1,
        seconds: 0.0,
        share: 0.2,
        key: None,
    };
    while let Some(name) = args.next() {
        let value = args.next().ok_or_else(|| format!("{name} needs a value"))?;
        let bad = || format!("{name} can't be {value}");
        let number = || {
            value
                .parse::<f64>()
                .ok()
                .filter(|v| *v >= 0.0)
                .ok_or_else(bad)
        };
        match name.as_str() {
            "--port" => o.port = value.parse().map_err(|_| bad())?,
            "--data" => o.data = (&value).into(),
            "--key" => o.key = Some((&value).into()),
            "--world" => o.world = value.clone(),
            "--people" => o.people = (number()? as usize).clamp(1, 200),
            "--wide" => o.wide = (number()? as i32).min(8),
            "--seconds" => o.seconds = number()?,
            "--share" => o.share = number()?,
            "--home" => {
                let two = value.split_once(',').ok_or_else(bad)?;
                let one = |s: &str| s.trim().parse::<i32>().map_err(|_| bad());
                o.home = [one(two.0)?, one(two.1)?];
            }
            _ => return Err(format!("unknown option {name}")),
        }
    }
    Ok(o)
}

/// A line to the server, as a page has one.
struct Line {
    number: usize,
    wire: Option<WebSocket>,
    /// What it says before anything else, one after the other.
    first: VecDeque<Vec<u8>>,
    tries_at: f64,
    asks_at: f64,
    asked: u32,
    people: People,
    looks_at: f64,
    lost: u32,
}

fn join(port: u16) -> std::io::Result<WebSocket> {
    let mut s = TcpStream::connect(("127.0.0.1", port))?;
    s.set_read_timeout(Some(Duration::from_secs(5)))?;
    write!(
        s,
        "GET /live HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nOrigin: http://127.0.0.1:{port}\r\nUpgrade: websocket\r\n\
         Connection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n"
    )?;
    let (mut head, mut b) = (Vec::new(), [0]);
    while !head.ends_with(b"\r\n\r\n") {
        s.read_exact(&mut b)?;
        head.push(b[0]);
    }
    if !head.starts_with(b"HTTP/1.1 101") {
        return Err(std::io::Error::other(
            String::from_utf8_lossy(&head).into_owned(),
        ));
    }
    WebSocket::new(s, true)
}

/// The first words of a line. The key is read each time, since a server that begins anew writes another one.
fn first(number: usize, key: Option<&Path>) -> VecDeque<Vec<u8>> {
    let mut all = VecDeque::from([Hello { version: VERSION }.write().to_vec()]);
    let key = key.and_then(|k| std::fs::read(k).ok());
    let key = key.and_then(|k| <[u8; 16]>::try_from(k).ok());
    let again = match number / NAMES.len() {
        0 => String::new(),
        n => format!(" {}", n + 1),
    };
    let name = Name::of(&format!("Bot {}{again}", NAMES[number % NAMES.len()]));
    if let (Some(key), Some(name)) = (key, name) {
        let mut b = [0; Called::MOST_BYTES];
        let len = Called { name }.write(&mut b);
        all.extend([IsBot { key }.write().to_vec(), b[..len].to_vec()]);
    }
    all
}

fn gone(_: Gone) -> String {
    "it has ended".into()
}

impl Line {
    fn new(number: usize, began: f64) -> Line {
        let mut people = People::default();
        people.began = began;
        Line {
            number,
            wire: None,
            first: VecDeque::new(),
            // One after the other.
            tries_at: number as f64 * 60.0,
            asks_at: 0.0,
            asked: 0,
            people,
            looks_at: 0.0,
            lost: 0,
        }
    }

    /// Hears what has come. An error: the line is lost.
    fn hear(&mut self, o: &Options, now: f64, cell: [i32; 2]) -> Result<(), String> {
        let Some(wire) = &mut self.wire else {
            if now >= self.tries_at {
                self.tries_at = now + AGAIN;
                if let Ok(wire) = join(o.port) {
                    (self.wire, self.asked, self.asks_at) = (Some(wire), 0, now);
                    self.first = first(self.number, o.key.as_deref());
                }
            }
            return Ok(());
        };
        let mut said = [0; ROOM];
        while let Some(len) = wire.hear(&mut said).map_err(gone)? {
            if self.people.hear(&said[..len], now, cell) == Said::OtherVersion {
                return Err("the server speaks another version".into());
            }
        }
        while !self.first.is_empty() && wire.is_free().map_err(gone)? {
            let word = self.first.pop_front().unwrap_or_default();
            wire.send(&mut |to| {
                to[..word.len()].copy_from_slice(&word);
                word.len()
            })
            .map_err(gone)?;
        }
        if now >= self.asks_at && self.first.is_empty() && wire.is_free().map_err(gone)? {
            self.asked += 1;
            // Not in step with the server, or each answer would wait equally long there.
            let aside = f64::from(self.asked * 17 % 50);
            self.asks_at = now + if self.asked < 10 { 100.0 } else { 1000.0 } + aside;
            let ask = Ask {
                sent: now + self.people.began,
            }
            .write();
            wire.send(&mut |to| {
                to[..ask.len()].copy_from_slice(&ask);
                ask.len()
            })
            .map_err(gone)?;
        }
        Ok(())
    }

    fn say(&mut self, now: f64, me: &client::people::Me) -> Result<(), String> {
        let mut b = [0; Mine::MOST_BYTES];
        let Some(wire) = &mut self.wire else {
            return Ok(());
        };
        if !self.first.is_empty() || !wire.is_free().map_err(gone)? {
            return Ok(());
        }
        let len = self.people.say(me, now, &mut b);
        let sent = wire.send(&mut |to| {
            to[..len].copy_from_slice(&b[..len]);
            len
        });
        sent.map_err(gone)
    }
}

/// Seconds of the processor that this program has used, and its memory in MB.
fn cost() -> [f64; 2] {
    let id = std::process::id().to_string();
    let out = Command::new("ps")
        .args(["-o", "cputime=,rss=", "-p", &id])
        .output();
    let text = out.map_or(String::new(), |o| {
        String::from_utf8_lossy(&o.stdout).into_owned()
    });
    let mut words = text.split_whitespace();
    let time = words.next().unwrap_or_default();
    // Days stand before a dash.
    let (days, time) = time.split_once('-').unwrap_or(("0", time));
    let secs = time
        .split(':')
        .filter_map(|p| p.parse::<f64>().ok())
        .fold(0.0, |s, p| s * 60.0 + p);
    let rss = words
        .next()
        .and_then(|w| w.parse::<f64>().ok())
        .unwrap_or(0.0);
    [
        secs + days.parse::<f64>().unwrap_or(0.0) * 86400.0,
        rss / 1024.0,
    ]
}

fn sum(bots: &[Bot]) -> Tally {
    let mut all = Tally::default();
    for b in bots {
        let t = &b.tally;
        all.metres += t.metres;
        for (to, one) in [
            (&mut all.crossed, t.crossed),
            (&mut all.rode, t.rode),
            (&mut all.waved, t.waved),
            (&mut all.rested, t.rested),
            (&mut all.stuck, t.stuck),
            (&mut all.left, t.left),
            (&mut all.fell, t.fell),
            (&mut all.asked, t.asked),
            (&mut all.no_way, t.no_way),
        ] {
            *to += one;
        }
        for i in 0..all.did.len() {
            all.did[i] += t.did[i];
            all.failed[i] += t.failed[i];
        }
        all.stood = all.stood.max(t.stood);
        all.longest = all.longest.max(t.longest);
        all.waited = all.waited.max(t.waited);
    }
    all
}

/// What was done, and how often that failed.
fn things(t: &Tally) -> String {
    let one = |thing: Thing| {
        let i = thing as usize;
        let (did, failed) = (t.did[i], t.failed[i]);
        format!("{did} {} (not {failed})", thing.name())
    };
    Thing::ALL.map(one).join(", ")
}

/// How many of them get about, looked at once a second.
#[derive(Default)]
struct Moves {
    next: f64,
    looks: [u32; 2],
    /// Of the last minute and of all.
    moved: [u32; 2],
    enough: [u32; 2],
    rested: [u32; 2],
    least: usize,
}
impl Moves {
    fn look(&mut self, now: f64, bots: &[Bot]) {
        if now < self.next {
            return;
        }
        self.next = now + 1000.0;
        let many = bots.iter().filter(|b| b.moves).count();
        let rests = bots.iter().filter(|b| b.rests()).count();
        self.least = if self.looks[0] == 0 {
            many
        } else {
            self.least.min(many)
        };
        for i in 0..2 {
            self.looks[i] += 1;
            self.moved[i] += many as u32;
            self.rested[i] += rests as u32;
            self.enough[i] += u32::from(many * 10 >= bots.len() * 7);
        }
    }

    /// A minute's words, after which the next one begins.
    fn told(&mut self, people: usize) -> String {
        let part = |all: [u32; 2], i: usize| f64::from(all[i]) / f64::from(self.looks[i].max(1));
        let text = format!(
            "{:.1} of {people} move (least {}, 14 of 20 for {:.0} % of the time), {:.1} rest; since the start \
             {:.1} move ({:.0} %), {:.1} rest",
            part(self.moved, 0),
            self.least,
            part(self.enough, 0) * 100.0,
            part(self.rested, 0),
            part(self.moved, 1),
            part(self.enough, 1) * 100.0,
            part(self.rested, 1),
        );
        for all in [
            &mut self.looks,
            &mut self.moved,
            &mut self.enough,
            &mut self.rested,
        ] {
            all[0] = 0;
        }
        text
    }
}

fn main() {
    let o = options(std::env::args().skip(1)).unwrap_or_else(|e| {
        eprintln!("{e}");
        std::process::exit(2);
    });
    let world = World::open(&o.data, &o.world, o.home, o.wide).unwrap_or_else(|e| {
        eprintln!("{e}");
        std::process::exit(1);
    });
    for n in &world.notes {
        println!("note: {n}");
    }
    let used: Vec<usize> = world
        .allowed
        .iter()
        .filter_map(|c| world.kind(*c))
        .collect();
    for (i, k) in world
        .kinds
        .iter()
        .enumerate()
        .filter(|k| used.contains(&k.0))
    {
        let s = &k.spots;
        let water = world.water_of(i).is_some();
        println!(
            "{}: {} ladders, {} lifts, {} crates, water {water}",
            k.name,
            s.ladders.len(),
            s.lifts.len(),
            s.crates.len()
        );
    }
    let world = Arc::new(world);
    let finder = Finder::new(world.clone(), o.share);
    let mut places = Places::default();
    for n in places.learn(&world, &finder) {
        println!("note: {n}");
    }
    let _ = std::io::stdout().flush();
    let mut touch = world.touch(true);
    touch.at_most(PAGES);
    let start = Instant::now();
    let since_1970 = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0.0, |d| d.as_secs_f64() * 1000.0);
    let mut bots: Vec<Bot> = (0..o.people).map(|n| Bot::new(n, &world)).collect();
    let mut lines: Vec<Line> = (0..o.people).map(|n| Line::new(n, since_1970)).collect();
    let mut yards = Yards::default();
    let mut others: Vec<Vec<(u32, Vec3)>> = vec![Vec::new(); o.people];
    let mut moves = Moves::default();
    let (mut last, mut next, mut told, mut before) = (0.0, 0.0, 0.0, cost());
    let (mut late, mut log) = (0.0f64, Vec::new());
    loop {
        let now = start.elapsed().as_secs_f64() * 1000.0;
        if now < next {
            std::thread::sleep(Duration::from_secs_f64((next - now) / 1000.0));
            continue;
        }
        let dt = ((now - last) / 1000.0) as f32;
        late = late.max(now - next);
        (last, next) = (
            now,
            (next + f64::from(TICK_MS)).max(now - f64::from(TICK_MS)),
        );

        for (bot, line) in bots.iter().zip(&mut lines) {
            if let Err(e) = line.hear(&o, now, bot.body.cell) {
                log.push(format!(
                    "{:.0} s, bot {}: the line is lost: {e}",
                    now / 1000.0,
                    bot.number
                ));
                (line.wire, line.tries_at, line.lost) = (None, now + AGAIN, line.lost + 1);
            }
        }
        // They all have the same clock, so whatever moves is where everybody has it.
        let clock = lines.iter().find_map(|l| l.people.time(now));
        touch.set_time(clock.unwrap_or(now / 1000.0));
        let mut answers: Vec<_> = finder.answers.try_iter().collect();
        for (i, (bot, line)) in bots.iter().zip(&mut lines).enumerate() {
            if now >= line.looks_at {
                line.looks_at = now + LOOKS;
                let me = WorldPos::new(bot.body.cell, bot.body.feet());
                let decks = |cell: [i32; 2], number: u16| {
                    touch.deck(world.kind(cell)? as u32, number as usize)
                };
                let all = line.people.others(now, &decks).iter();
                let all = all.filter(|p| !p.empty).map(|p| (p.id, p.at.from(me)));
                others[i] = all.filter(|o| o.1.length() < GREETS).collect();
                others[i].sort_by(|a, b| a.1.length_squared().total_cmp(&b.1.length_squared()));
            }
        }
        let mut cells: Vec<[i32; 2]> = bots.iter().map(|b| b.body.cell).collect();
        cells.sort_unstable();
        cells.dedup();
        yards.keep(&cells);
        let dt = dt.min(bots::body::MOST);
        for cell in cells {
            let mut here: Vec<&mut Bot> = bots.iter_mut().filter(|b| b.body.cell == cell).collect();
            let crates = yards.places(&world, &touch, cell);
            yards.with(&world, &mut touch, cell, |touch| {
                for bot in &mut here {
                    let i = bot.number;
                    let mut n = Now {
                        world: &world,
                        touch: &mut *touch,
                        finder: &finder,
                        time: now / 1000.0,
                        clock,
                        others: &others[i],
                        crates: &crates,
                        places: &mut places,
                        log: &mut log,
                    };
                    while let Some(k) = answers.iter().position(|a| a.0 == i) {
                        let (_, answer) = answers.remove(k);
                        bot.hear(answer, &mut n);
                    }
                    bot.go(&mut n, dt);
                }
            });
            // Of those here the one who pushes has the server's answer to that.
            let speaks = here.iter().position(|b| b.body.goes.is_some()).unwrap_or(0);
            let told = here
                .get(speaks)
                .and_then(|b| lines[b.number].people.yards(now));
            here.retain(|b| b.body.cell == cell);
            yards.go(&world, &mut touch, cell, &mut here, told, now, dt);
        }
        for (bot, line) in bots.iter().zip(&mut lines) {
            let me = bot.body.me(&touch, bot.stance());
            if let Err(e) = line.say(now, &me) {
                log.push(format!(
                    "{:.0} s, bot {}: the line is lost: {e}",
                    now / 1000.0,
                    bot.number
                ));
                (line.wire, line.tries_at, line.lost) = (None, now + AGAIN, line.lost + 1);
            }
        }
        moves.look(now, &bots);
        for l in log.drain(..) {
            println!("{l}");
        }
        let over = o.seconds > 0.0 && now / 1000.0 >= o.seconds;
        if now - told >= 60_000.0 || over {
            let (t, is) = (sum(&bots), cost());
            println!(
                "{:.0} s: {} of {} there, {:.1} km, {} cells crossed ({} riding), {}, \
                 {} waves, {} rests; {}; stuck {}, left {}, put back {}, ways {} (none {}); longest stuck {:.1} s, for a way {:.1} s, stood {:.1} s; \
                 {:.1} % of a processor, {:.0} MB, a tick {late:.0} ms late, lines lost {}; {} thousand places known, {} zones forgotten, {} pages",
                now / 1000.0,
                lines.iter().filter(|l| l.wire.is_some()).count(),
                bots.len(),
                t.metres / 1000.0,
                t.crossed,
                t.rode,
                things(&t),
                t.waved,
                t.rested,
                moves.told(bots.len()),
                t.stuck,
                t.left,
                t.fell,
                t.asked,
                t.no_way,
                t.longest,
                t.waited,
                t.stood,
                (is[0] - before[0]) / (now - told).max(1.0) * 100_000.0,
                is[1],
                lines.iter().map(|l| l.lost).sum::<u32>(),
                finder.known()[0] / 1000,
                finder.known()[1],
                touch.stats().pages,
            );
            (told, before, late) = (now, is, 0.0);
            let _ = std::io::stdout().flush();
            if over {
                // So that a test run can fail by it.
                std::process::exit(if t.longest > STUCK || t.stood > STUCK {
                    3
                } else {
                    0
                });
            }
        }
    }
}
