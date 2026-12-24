//! Plays bots against the server on this computer: see `lib.rs`.
//!
//! `bots --port 8200 [--data out] [--world world] [--people 20] [--home 0,0] [--wide 1] [--seconds 0] [--share 0.5]
//! [--key file]`
//!
//! `home` is the cell that they stay round, `wide` how many cells they go from there, and `share` the part of a
//! processor that looking for ways may take. `key` is the file into which the server
//! has written its secret (`server --bot-key file`): without it they have no names. Without `seconds` they stay for good. Each minute it says what they have
//! done and what that cost, and at once where one of them is stuck. The ways are those of `<world>.ways`, as in a page.
//! For zones that aren't in there it looks for them before anybody comes in, which takes minutes.

use bots::bot::{Bot, STUCK, Tally};
use bots::crowd::Crowd;
use bots::data::World;
use bots::day::{Places, Thing};
use bots::finder::Finder;
use bots::known::Known;
use bots::line::Talk;
use net::TICK_MS;
use server::wire::WebSocket;
use std::io::{Read, Write};
use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

/// Pages of solid shapes that all bots together keep, at 16 KiB each.
const PAGES: usize = 1000;
/// Milliseconds before a lost line is tried again.
const AGAIN: f64 = 3000.0;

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
        share: 0.5,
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
    wire: Option<WebSocket>,
    talk: Talk,
    tries_at: f64,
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

/// The server's secret. It is read each time, since a server that begins anew writes another one.
fn read(key: Option<&Path>) -> Option<[u8; 16]> {
    std::fs::read(key?).ok()?.try_into().ok()
}

impl Line {
    fn new(number: usize, began: f64) -> Line {
        Line {
            wire: None,
            talk: Talk::new(number, began),
            // One after the other.
            tries_at: number as f64 * 60.0,
            lost: 0,
        }
    }

    /// Hears what has come. An error: the line is lost.
    fn hear(&mut self, o: &Options, now: f64, cell: [i32; 2]) -> Result<(), String> {
        if let Some(wire) = &mut self.wire {
            return self.talk.hear(wire, now, cell);
        }
        if now >= self.tries_at {
            self.tries_at = now + AGAIN;
            if let Ok(wire) = join(o.port) {
                self.wire = Some(wire);
                self.talk.begin(now, read(o.key.as_deref()));
            }
        }
        Ok(())
    }

    fn say(&mut self, now: f64, me: &client::people::Me) -> Result<(), String> {
        let Some(wire) = &mut self.wire else {
            return Ok(());
        };
        self.talk.say(wire, now, me)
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
            (&mut all.turned, t.turned),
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
    let (known, notes) = Known::of_file(&o.data, &o.world, &world);
    for n in notes {
        println!("note: {n}");
    }
    let finder = Finder::with(world.clone(), o.share, Some(known));
    let mut places = Places::default();
    for n in places.learn(&world, &finder) {
        println!("note: {n}");
    }
    let _ = std::io::stdout().flush();
    let mut crowd = Crowd::new(world, finder, places, o.people, PAGES);
    let start = Instant::now();
    let since_1970 = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0.0, |d| d.as_secs_f64() * 1000.0);
    let mut lines: Vec<Line> = (0..o.people).map(|n| Line::new(n, since_1970)).collect();
    let mut moves = Moves::default();
    let (mut last, mut next, mut told, mut before) = (0.0, 0.0, 0.0, cost());
    let mut late = 0.0f64;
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

        for (bot, line) in crowd.bots.iter().zip(&mut lines) {
            if let Err(e) = line.hear(&o, now, bot.body.cell) {
                crowd.log.push(format!(
                    "{:.0} s, bot {}: the line is lost: {e}",
                    now / 1000.0,
                    bot.number
                ));
                (line.wire, line.tries_at, line.lost) = (None, now + AGAIN, line.lost + 1);
            }
        }
        let mut talks: Vec<&mut Talk> = lines.iter_mut().map(|l| &mut l.talk).collect();
        crowd.go(&mut talks, now, dt);
        for (bot, line) in crowd.bots.iter().zip(&mut lines) {
            let me = bot.me(&crowd.touch);
            if let Err(e) = line.say(now, &me) {
                crowd.log.push(format!(
                    "{:.0} s, bot {}: the line is lost: {e}",
                    now / 1000.0,
                    bot.number
                ));
                (line.wire, line.tries_at, line.lost) = (None, now + AGAIN, line.lost + 1);
            }
        }
        moves.look(now, &crowd.bots);
        for l in crowd.log.drain(..) {
            println!("{l}");
        }
        let over = o.seconds > 0.0 && now / 1000.0 >= o.seconds;
        if now - told >= 60_000.0 || over {
            let (t, is) = (sum(&crowd.bots), cost());
            println!(
                "{:.0} s: {} of {} there, {:.1} km, {} cells crossed ({} riding), {}, \
                 {} waves, {} rests; {}; stuck {}, left {}, turned back {}, put back {}, ways {} (none {}); longest stuck {:.1} s, for a way {:.1} s, stood {:.1} s; \
                 {:.1} % of a processor, {:.0} MB, a tick {late:.0} ms late, lines lost {}; {} thousand places known, {} ways at once, {} zones forgotten, {} pages",
                now / 1000.0,
                lines.iter().filter(|l| l.wire.is_some()).count(),
                crowd.bots.len(),
                t.metres / 1000.0,
                t.crossed,
                t.rode,
                things(&t),
                t.waved,
                t.rested,
                moves.told(crowd.bots.len()),
                t.stuck,
                t.left,
                t.turned,
                t.fell,
                t.asked,
                t.no_way,
                t.longest,
                t.waited,
                t.stood,
                (is[0] - before[0]) / (now - told).max(1.0) * 100_000.0,
                is[1],
                lines.iter().map(|l| l.lost).sum::<u32>(),
                crowd.finder.known()[0] / 1000,
                crowd.finder.at_once(),
                crowd.finder.known()[1],
                crowd.touch.stats().pages,
            );
            (told, before, late) = (now, is, 0.0);
            let _ = std::io::stdout().flush();
            if over {
                // So that a test run can fail by it.
                std::process::exit(if t.longest > STUCK + 0.1 || t.stood > STUCK + 0.1 {
                    3
                } else {
                    0
                });
            }
        }
    }
}
