//! Plays a crowd against the server, over real connections, and says what it costs and how true the picture is
//! that each of them would see.
//!
//! `walkers [--people 100] [--wide 400] [--seconds 20] [--lost 0] [--twice 0] [--late 0] [--port N]`
//!
//! They walk, run and ride in circles on a square of `wide` metres. `lost` and `twice` are messages in a
//! hundred, and `late` is by how many milliseconds one may come later, on the way there and on the way back,
//! so that they also overtake each other. Without a port it starts the server beside it.
//!
//! Everybody's way is known here, so it can be said for each of those that a page shows how far they are from
//! where they really were, how long ago that was, and by how much a picture's step was too long or too short.

use net::{Company, Hello, Id, MOST_PEOPLE, Mine, News, State, TICK_MS, VERSION, Welcome};
use server::wire::{WebSocket, Wire};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicU16, Ordering};
use std::time::{Duration, Instant};

const THREADS: usize = 8;
/// So many of the pages draw 120 pictures a second. The others only listen.
const DRAW: usize = 16;
const PICTURE_MS: f64 = 1000.0 / 120.0;
/// Seconds at the start that don't count, until everybody is there.
const BEGINS: f64 = 5.0;

#[derive(Clone, Copy)]
struct Plan {
    people: usize,
    wide: f32,
    seconds: f64,
    lost: f64,
    twice: f64,
    late: f64,
    port: u16,
}

/// The same numbers every time.
struct Rng(u32);
impl Rng {
    fn next(&mut self) -> f64 {
        self.0 = self.0.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(self.0 >> 8) / f64::from(1 << 24)
    }
}

/// Where one of them is at a time.
fn truth(n: usize, wide: f32, ms: f64) -> State {
    let mut r = Rng(n as u32 * 7919 + 1);
    let mut upto = |a: f32, b: f32| a + (b - a) * r.next() as f32;
    // Some hundred numbers in, neighbours have nothing to do with each other any more.
    (0..8).for_each(|_| {
        upto(0.0, 1.0);
    });
    let rides = n % 4 == 3;
    let speed = if rides {
        upto(20.0, 40.0)
    } else {
        [1.5, 5.0, 10.0][n % 3]
    };
    let radius = if rides {
        upto(60.0, 120.0)
    } else {
        upto(5.0, 30.0)
    };
    let middle = [upto(-0.5, 0.5) * wide, upto(-0.5, 0.5) * wide];
    // The angle runs in full precision, or a step would be rounded after some minutes.
    let a = f64::from(speed / radius) * ms / 1000.0 + f64::from(upto(0.0, std::f32::consts::TAU));
    let (sin, cos) = (a.sin() as f32, a.cos() as f32);
    State {
        cell: [0, 0],
        feet: [middle[0] + radius * cos, 10.0, middle[1] + radius * sin],
        velocity: [-speed * sin, 0.0, speed * cos],
        yaw: -a as f32,
        bank: if rides { 0.5 } else { 0.0 },
        on_ground: true,
        rides: rides.into(),
        ..State::default()
    }
    .settled()
}

/// A line that loses, doubles and holds back.
struct BadLine {
    rng: Rng,
    waits: Vec<(f64, Vec<u8>)>,
}
impl BadLine {
    fn put(&mut self, plan: &Plan, now: f64, what: &[u8]) {
        for _ in 0..1 + u32::from(self.rng.next() * 100.0 < plan.twice) {
            if self.rng.next() * 100.0 >= plan.lost {
                let at = now + self.rng.next() * plan.late;
                self.waits.push((at, what.to_vec()));
            }
        }
    }
    fn take(&mut self, now: f64) -> Option<(f64, Vec<u8>)> {
        let due = |w: &(usize, &(f64, Vec<u8>))| w.1.0 <= now;
        let first = self.waits.iter().enumerate().filter(due);
        let first = first.min_by(|a, b| a.1.0.total_cmp(&b.1.0))?.0;
        Some(self.waits.remove(first))
    }
}

/// What was measured, of one page or of many.
#[derive(Default)]
struct Sums {
    up: u64,
    down: u64,
    messages: [u64; 2],
    seen: Vec<f32>,
    /// Microseconds that a picture's list took.
    took: Vec<f32>,
    /// Of each one shown: metres to the side of their way, milliseconds ago, and metres of a step too much.
    off: Vec<f32>,
    ago: Vec<f32>,
    step: Vec<f32>,
    /// Milliseconds for which somebody was more than a metre beside their way, each time.
    astray: Vec<f32>,
    again: u32,
}
impl Sums {
    fn add(&mut self, o: Sums) {
        self.up += o.up;
        self.down += o.down;
        self.messages = [0, 1].map(|i| self.messages[i] + o.messages[i]);
        self.seen.extend(o.seen);
        self.took.extend(o.took);
        self.off.extend(o.off);
        self.ago.extend(o.ago);
        self.step.extend(o.step);
        self.astray.extend(o.astray);
        self.again += o.again;
    }
}

struct Page {
    n: usize,
    wire: Option<WebSocket>,
    id: Option<Id>,
    company: Company,
    lines: [BadLine; 2],
    /// Its clock runs so many milliseconds ahead of ours.
    ahead: f64,
    says_at: f64,
    draws_at: f64,
    /// The last picture: when it was, where each one stood, and since when they are beside their way.
    was: HashMap<Id, (f64, State, f64)>,
    sums: Sums,
}

fn join(port: u16) -> std::io::Result<WebSocket> {
    let mut s = TcpStream::connect(("127.0.0.1", port))?;
    s.set_read_timeout(Some(Duration::from_secs(10)))?;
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
        let text = String::from_utf8_lossy(&head).into_owned();
        return Err(std::io::Error::other(text));
    }
    let mut wire = WebSocket::new(s, true)?;
    let hello = Hello { version: VERSION }.write();
    let _ = wire.send(&mut |to| {
        to[..2].copy_from_slice(&hello);
        2
    });
    Ok(wire)
}

fn length(v: [f32; 3]) -> f32 {
    v.iter().map(|x| x * x).sum::<f32>().sqrt()
}

impl Page {
    fn new(n: usize) -> Page {
        let line = |k: usize| BadLine {
            rng: Rng((n * 2 + k) as u32 * 104_729 + 3),
            waits: Vec::new(),
        };
        let mut r = Rng(n as u32 * 31 + 5);
        Page {
            n,
            wire: None,
            id: None,
            company: Company::new(),
            lines: [line(0), line(1)],
            ahead: r.next() * 1e6,
            says_at: r.next() * f64::from(TICK_MS),
            draws_at: r.next() * PICTURE_MS,
            was: HashMap::new(),
            sums: Sums::default(),
        }
    }

    fn go(&mut self, plan: &Plan, who: &[AtomicU16], start: Instant) {
        let now = start.elapsed().as_secs_f64() * 1000.0;
        let counts = now > BEGINS * 1000.0;
        if self.wire.is_none() {
            if let Ok(wire) = join(plan.port) {
                self.sums.again += u32::from(self.id.take().is_some());
                self.wire = Some(wire);
                self.company.clear();
            }
            return;
        }
        if self.talk(plan, who, now, counts).is_none() {
            self.wire = None;
        }
        if self.n < DRAW && now >= self.draws_at {
            self.draws_at = (self.draws_at + PICTURE_MS).max(now - PICTURE_MS);
            self.draw(plan, who, now, counts);
        }
    }

    /// None: the connection has ended.
    fn talk(&mut self, plan: &Plan, who: &[AtomicU16], now: f64, counts: bool) -> Option<()> {
        let wire = self.wire.as_mut()?;
        let mut said = [0; News::MOST_BYTES];
        while let Some(len) = wire.hear(&mut said).ok()? {
            let said = &said[..len];
            if let Some(w) = Welcome::read(said).filter(|_| self.id.is_none()) {
                who[w.id.number()].store(self.n as u16, Ordering::Relaxed);
                self.id = Some(w.id);
                continue;
            }
            if counts {
                self.sums.down += len as u64;
                self.sums.messages[1] += 1;
            }
            self.lines[1].put(plan, now, said);
        }
        let me = truth(self.n, plan.wide, now);
        while let Some((came, said)) = self.lines[1].take(now) {
            if let Some(news) = News::read(&said) {
                self.company.hear(&news, came + self.ahead, me.cell);
            }
        }
        if self.id.is_some() && now >= self.says_at {
            self.says_at = (self.says_at + f64::from(TICK_MS)).max(now - f64::from(TICK_MS));
            let mine = Mine {
                watches: false,
                heard: self.company.heard(),
                time: (now + self.ahead) as u32,
                state: me,
                goes: None,
                begun: 0,
            };
            let mut b = [0; Mine::MOST_BYTES];
            let len = mine.write(&mut b);
            self.lines[0].put(plan, now, &b[..len]);
        }
        while wire.is_free().ok()? {
            let Some((_, what)) = self.lines[0].take(now) else {
                break;
            };
            if counts {
                self.sums.up += what.len() as u64;
                self.sums.messages[0] += 1;
            }
            let sent = wire.send(&mut |to| {
                to[..what.len()].copy_from_slice(&what);
                what.len()
            });
            sent.ok()?;
        }
        Some(())
    }

    fn draw(&mut self, plan: &Plan, who: &[AtomicU16], now: f64, counts: bool) {
        let began = Instant::now();
        let people = self.company.people(now + self.ahead);
        let took = began.elapsed().as_secs_f32() * 1e6;
        if !counts {
            return;
        }
        self.sums.seen.push(people.len() as f32);
        self.sums.took.push(took);
        let mut is = HashMap::with_capacity(people.len());
        for p in people {
            let n = usize::from(who[p.id.number()].load(Ordering::Relaxed));
            let real = truth(n, plan.wide, now);
            let [vx, _, vz] = real.velocity;
            let speed = vx.hypot(vz);
            // How long ago they were nearest to where they are shown: a few steps along the circle find it.
            let mut ago = 150.0;
            for _ in 0..4 {
                let then = truth(n, plan.wide, now - ago);
                let [x, _, z] = then.from(&p.state);
                let along = (x * then.velocity[0] + z * then.velocity[2]) / speed;
                ago += f64::from(along / speed) * 1000.0;
            }
            self.sums.ago.push(ago as f32);
            let side = length(truth(n, plan.wide, now - ago).from(&p.state));
            self.sums.off.push(side);
            let mut since = now;
            if let Some(&(then, was, astray)) = self.was.get(&p.id) {
                let went = length(p.state.from(&was));
                let way = speed * ((now - then) / 1000.0) as f32;
                // Pictures here are up to some milliseconds late, so it is told for one of 120 a second. And when
                // this computer itself hung, it wasn't a step for anybody.
                if now - then < 25.0 {
                    let part = (PICTURE_MS / (now - then)).min(1.0) as f32;
                    self.sums.step.push((went - way).abs() * part);
                }
                if side > 1.0 {
                    since = astray;
                } else if then > astray {
                    self.sums.astray.push((now - astray) as f32);
                }
            }
            is.insert(p.id, (now, p.state, since));
        }
        self.was = is;
    }
}

fn parts(v: &mut [f32]) -> [f32; 3] {
    v.sort_unstable_by(f32::total_cmp);
    [0.5, 0.99, 1.0].map(|p| match v.len() {
        0 => f32::NAN,
        n => v[((n - 1) as f64 * p) as usize],
    })
}

/// The server's own numbers.
fn stats(port: u16) -> HashMap<String, f64> {
    let read = || -> std::io::Result<String> {
        let mut s = TcpStream::connect(("127.0.0.1", port))?;
        let host = format!("Host: 127.0.0.1:{port}");
        write!(
            s,
            "GET /live/stats HTTP/1.1\r\n{host}\r\nConnection: close\r\n\r\n"
        )?;
        let mut text = String::new();
        s.read_to_string(&mut text)?;
        Ok(text)
    };
    let text = read().unwrap_or_default();
    let body = text.split_once("\r\n\r\n").map_or("", |t| t.1);
    let pairs = body.trim_matches(['{', '}']).split(',');
    let pair = |p: &str| {
        let (name, value) = p.split_once(':')?;
        Some((name.trim_matches('"').to_string(), value.parse().ok()?))
    };
    pairs.filter_map(pair).collect()
}

/// Seconds of the processor that a process has used.
fn processor(id: u32) -> f64 {
    let out = Command::new("ps")
        .args(["-o", "cputime=", "-p", &id.to_string()])
        .output();
    let text = out.map_or(String::new(), |o| {
        String::from_utf8_lossy(&o.stdout).into_owned()
    });
    text.trim()
        .split(':')
        .filter_map(|p| p.parse::<f64>().ok())
        .fold(0.0, |s, p| s * 60.0 + p)
}

/// The server beside this program, on a free port.
fn server() -> (Child, u16) {
    let beside = std::env::current_exe()
        .expect("a place")
        .with_file_name("server");
    let mut child = Command::new(&beside)
        .args(["--port", "0", "--dir", "."])
        .stdout(Stdio::piped())
        .spawn()
        .unwrap_or_else(|e| panic!("{}: {e}", beside.display()));
    let mut line = String::new();
    let out = child.stdout.take().expect("piped");
    BufReader::new(out)
        .read_line(&mut line)
        .expect("its address");
    let port = line.trim().trim_end_matches('/').rsplit(':').next();
    let port = port.and_then(|p| p.parse().ok()).expect("a port");
    (child, port)
}

fn main() {
    let mut plan = Plan {
        people: 100,
        wide: 400.0,
        seconds: 20.0,
        lost: 0.0,
        twice: 0.0,
        late: 0.0,
        port: 0,
    };
    let mut args = std::env::args().skip(1);
    while let Some(name) = args.next() {
        let value = args.next().and_then(|v| v.parse::<f64>().ok());
        let Some(v) = value.filter(|v| *v >= 0.0) else {
            eprintln!("{name} needs a number");
            std::process::exit(2);
        };
        match name.as_str() {
            "--people" => plan.people = (v as usize).clamp(1, MOST_PEOPLE),
            "--wide" => plan.wide = v as f32,
            "--seconds" => plan.seconds = v,
            "--lost" => plan.lost = v,
            "--twice" => plan.twice = v,
            "--late" => plan.late = v,
            "--port" => plan.port = v as u16,
            _ => {
                eprintln!("unknown option {name}");
                std::process::exit(2);
            }
        }
    }
    let mut ours = None;
    if plan.port == 0 {
        let (child, port) = server();
        (ours, plan.port) = (Some(child), port);
    }

    let who: Vec<AtomicU16> = (0..MOST_PEOPLE).map(|_| AtomicU16::new(0)).collect();
    let start = Instant::now();
    let end = BEGINS + plan.seconds;
    let id = ours.as_ref().map(Child::id);
    let (mut all, mut before, mut after) = (Sums::default(), HashMap::new(), HashMap::new());
    let mut used = [0.0; 2];
    std::thread::scope(|s| {
        let play = |t: usize| {
            let who = &who;
            move || {
                let mut pages: Vec<Page> =
                    (t..plan.people).step_by(THREADS).map(Page::new).collect();
                while start.elapsed().as_secs_f64() < end + 0.5 {
                    pages.iter_mut().for_each(|p| p.go(&plan, who, start));
                    std::thread::sleep(Duration::from_millis(1));
                }
                pages.into_iter().map(|p| p.sums).collect::<Vec<_>>()
            }
        };
        let all_pages: Vec<_> = (0..THREADS).map(|t| s.spawn(play(t))).collect();
        std::thread::sleep(Duration::from_secs_f64(BEGINS));
        (before, used[0]) = (stats(plan.port), id.map_or(0.0, processor));
        std::thread::sleep(Duration::from_secs_f64(plan.seconds));
        (after, used[1]) = (stats(plan.port), id.map_or(0.0, processor));
        for sums in all_pages
            .into_iter()
            .flat_map(|p| p.join().expect("a thread"))
        {
            all.add(sums);
        }
    });
    if let Some(mut child) = ours {
        let _ = child.kill();
        let _ = child.wait();
    }

    let of =
        |name: &str| after.get(name).unwrap_or(&f64::NAN) - before.get(name).unwrap_or(&f64::NAN);
    let (secs, n) = (plan.seconds + 0.5, plan.people as f64);
    // In front of each message: 8 bytes there, 4 back, and 52 of TCP and IP.
    let line =
        |bytes: u64, messages: u64, head: f64| (bytes as f64 + messages as f64 * head) / secs / n;
    println!(
        "{} people on {} m, lost {} %, twice {} %, late {} ms",
        plan.people, plan.wide, plan.lost, plan.twice, plan.late
    );
    println!(
        "  bytes a second of each: up {:.0} ({:.0} on the line), down {:.0} ({:.0} on the line)",
        all.up as f64 / secs / n,
        line(all.up, all.messages[0], 60.0),
        all.down as f64 / secs / n,
        line(all.down, all.messages[1], 56.0),
    );
    println!(
        "  server: {:.2} ms a tick, the longest of the last second {:.2} ms, {:.1} % of one processor; \
         states a tick {:.0}, old {}, refused {}, leaps {}, skipped {}",
        of("work_ms") / of("ticks"),
        after.get("longest_tick_ms").unwrap_or(&f64::NAN),
        (used[1] - used[0]) / plan.seconds * 100.0,
        of("states_out") / of("ticks"),
        of("old"),
        of("refused"),
        of("leaps"),
        of("skipped"),
    );
    let [half, most, worst] = parts(&mut all.seen);
    println!(
        "  others in sight: half {half}, 99 % {most}, most {worst}; connected again {}",
        all.again
    );
    for (what, v) in [
        ("microseconds for a picture's list", &mut all.took),
        ("metres beside their way", &mut all.off),
        ("milliseconds in the past", &mut all.ago),
        ("metres that a step was off", &mut all.step),
        ("milliseconds more than a metre beside it", &mut all.astray),
    ] {
        let [half, most, worst] = parts(v);
        println!(
            "  {what}: half {half:.3}, 99 % {most:.3}, worst {worst:.3}, of {}",
            v.len()
        );
    }
}
