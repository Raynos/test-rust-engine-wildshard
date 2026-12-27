//! Steps that a test has the player do, and pictures of what they lead to. Everything but the window is
//! the same as in play.

use std::cell::RefCell;
use std::collections::VecDeque;
use std::fs::File;
use std::io::BufWriter;
use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::sync::Arc;
use std::sync::mpsc::{Receiver, TryRecvError, channel};
use std::time::{Duration, Instant};

use client::native::{Engine, Said};
use client::report::{FrameRow, Now, frame};
use stand::{Canvas, Shot};

use crate::Asked;
use crate::lands::{self, Lands};
use crate::losses::{Losses, Verdict, without_losses};
use crate::music::Music;
use crate::quit::{CARD, quit};
use crate::saved::{Frame, Saved, Shelf};
use crate::ui::{Ask, Front, Scene};

#[derive(Clone, Debug)]
pub enum Step {
    /// `press:KeyF`, `down:KeyW`, `up:KeyW`
    Key(String, bool, bool),
    /// `wait:2.5`, in seconds
    Wait(f64),
    /// `look:300,0`: the mouse, in points
    Look(i32, i32),
    /// `go:0,0,0,10,30,-20,1.5,-0.2`: a pose as in `flight.rs`. Goes on once everything there is in.
    Go(Box<[f64; 8]>),
    /// `shot:/some/where.png`
    Shot(PathBuf),
    /// `tap:640,400`: a click there, in points
    Tap([f64; 2]),
    /// `type:Heron`
    Type(String),
    /// `call:Marigold_Vex`: what others read over one's head; prints what the rules leave of it
    Call(String),
    /// `hero`: the next one
    Hero,
    /// `still`: from now on wind, water and light stand still
    Still,
    /// `size:0.85`: from now on the world is drawn that large each way, and not as large as the card can
    Size(f64),
    /// `say`: a line of numbers
    Say,
    /// `me`: who one is, the settings and the window
    Me,
    /// `window:1100x700`: the window gets that size, in points. Without one the picture does, and what is remembered.
    Window([f64; 2]),
    /// `tell`: how things stand, as one line of JSON behind the word `tell`
    Tell,
    /// `wheel:-300`: the mouse's wheel over the menu, in points, above 0 for up
    Wheel(f64),
    /// `music:/some/where.f32`: ten seconds of the music as it would be heard now, both sides mixed, 32000 numbers a
    /// second. Only without a window and with `--volume`: it is rendered into memory, and nothing sounds.
    Music(PathBuf),
    /// `fly:/some/where.json`: along a path of `tools/flight/scenarios`, by the clock. Goes on once it is flown.
    Fly(PathBuf),
    /// `full`: full screen or back, as the Mac's own key does it. Only with a window that is seen.
    Full,
    /// `hang`: the drawing thread hangs from now on.
    Hang,
    /// `listen`: from now on each line of the standard input has steps. After each it prints `done`.
    Listen,
    /// `shown`: what the screen showed since the last time. Only with a window that is on it.
    Shown,
}

pub fn steps(all: &str) -> Result<Vec<Step>, String> {
    all.split_whitespace()
        .map(|s| step(s).ok_or(format!("{s} is no step")))
        .collect()
}
fn step(s: &str) -> Option<Step> {
    let (what, with) = s.split_once(':').unwrap_or((s, ""));
    Some(match what {
        "press" => Step::Key(with.into(), true, true),
        "down" => Step::Key(with.into(), true, false),
        "up" => Step::Key(with.into(), false, true),
        "wait" => Step::Wait(with.parse().ok()?),
        "look" => {
            let (x, y) = with.split_once(',')?;
            Step::Look(x.parse().ok()?, y.parse().ok()?)
        }
        "go" => {
            let all: Vec<f64> = with.split(',').map_while(|n| n.parse().ok()).collect();
            Step::Go(Box::new(all.try_into().ok()?))
        }
        "shot" => Step::Shot(with.into()),
        "tap" => {
            let (x, y) = with.split_once(',')?;
            Step::Tap([x.parse().ok()?, y.parse().ok()?])
        }
        "type" => Step::Type(with.into()),
        "call" => Step::Call(with.replace('_', " ")),
        "hero" => Step::Hero,
        "still" => Step::Still,
        "size" => Step::Size(with.parse().ok()?),
        "say" => Step::Say,
        "me" => Step::Me,
        "window" => {
            let (w, h) = with.split_once('x')?;
            Step::Window([w.parse().ok()?, h.parse().ok()?])
        }
        "tell" => Step::Tell,
        "wheel" => Step::Wheel(with.parse().ok()?),
        "music" => Step::Music(with.into()),
        "fly" => Step::Fly(with.into()),
        "full" => Step::Full,
        "hang" => Step::Hang,
        "listen" => Step::Listen,
        "shown" => Step::Shown,
        _ => return None,
    })
}

/// For so long at most a step may wait for the engine.
const PATIENCE: Duration = Duration::from_secs(120);
/// So often it says what a place still waits for.
const TELLS: Duration = Duration::from_secs(10);

/// What is flown: the poses, how often, and how many seconds each time takes.
type Flown = (Vec<[f64; 8]>, f64, f64);
fn path(file: &Path) -> Result<Flown, String> {
    let wrong = |e: &dyn std::fmt::Display| format!("{}: {e}", file.display());
    let text = std::fs::read(file).map_err(|e| wrong(&e))?;
    let all: serde_json::Value = serde_json::from_slice(&text).map_err(|e| wrong(&e))?;
    let poses: Vec<[f64; 8]> =
        serde_json::from_value(all["poses"].clone()).map_err(|e| wrong(&e))?;
    let number = |name: &str| all[name].as_f64().ok_or(wrong(&format!("no {name}")));
    Ok((poses, number("laps")?, number("lapSeconds")?))
}

/// If no picture comes for so long after the engine has stopped, none will.
const NO_PICTURE: Duration = Duration::from_secs(3);

/// Why the picture at a place isn't as good as it gets yet.
fn waits_for(e: &Engine, since: Duration) -> String {
    let n = |n| e.now(n);
    format!(
        "not there after {:.0} s: state {}, {} frames, {} groups on their way, {} pages wait \
         for the card, shaders: {} queued, {} being made, {} drawn once",
        since.as_secs_f64(),
        n(Now::State),
        n(Now::Frames),
        n(Now::InFlight),
        n(Now::PagesWaiting),
        n(Now::Queued),
        n(Now::Compiling),
        n(Now::Warming),
    )
}

/// Does one step after another, a little in each round, so that a window's loop can drive it too.
pub struct Player {
    steps: VecDeque<Step>,
    waits: Waits,
    since: Instant,
    /// When it last said what it waits for.
    told: Instant,
    began: Instant,
    asked: u32,
    is_still: bool,
    size: Option<f64>,
    frames: (f64, Instant),
    /// The size that the window is to have. Whoever has the window takes it.
    pub window: Option<[f64; 2]>,
    /// It is to be in full screen, or no longer.
    pub turns: bool,
    /// Lines that come while it runs, and whether the last one has yet to be answered.
    lines: Option<(Receiver<String>, bool)>,
    /// Where the music goes that is to be written down.
    pub records: Option<PathBuf>,
}
enum Waits {
    Nothing,
    Until(Instant),
    Request,
    /// Until that is flown, at the latest at this time.
    Flight(Instant),
    Shot(PathBuf, Receiver<Shot>),
}

/// What the engine has said so far.
#[derive(Default)]
pub struct Heard {
    pub error: Option<String>,
    /// It asks for a new one of itself, because it can't go on: why.
    pub again: Option<String>,
    /// What it runs on.
    pub machine: String,
    /// The last things it said.
    pub log: VecDeque<String>,
    /// The files of the world that can't be read. The engine goes on without them.
    pub lacks: Vec<String>,
    pub done: Vec<u32>,
    /// The look of this zone's talks, and what is said right now: see `talk.rs`.
    pub talk_look: String,
    pub talk: String,
    /// For [`crate::saved::Saved::heed`].
    pub known: Option<String>,
    pub pools: Option<String>,
}
/// The file that something is said about, as in `no hero: ./data/spirit.wshero: status 404`.
fn file_of(said: &str) -> Option<String> {
    let path = said.split_once("./data/")?.1;
    let end = path.find([':', ' ', '?', ',']).unwrap_or(path.len());
    Some(path[..end].to_string()).filter(|f| !f.is_empty())
}
impl Heard {
    pub fn hear(&mut self, s: Said) {
        match s {
            Said::Error(e) => {
                self.error.get_or_insert(e);
            }
            Said::Done(id) => self.done.push(id),
            Said::Word(name, text) if name == "machine" => self.machine = text,
            Said::Word(name, text) if name == "known" => self.known = Some(text),
            Said::Word(name, text) if name == "talk_look" => self.talk_look = text,
            Said::Word(name, text) if name == "talk" => self.talk = text,
            // Long, and for reports.
            Said::Word(name, _) if name == "zones" => {}
            Said::Word(name, text) => {
                println!("{name}: {text}");
                if name == "pools" {
                    self.pools = Some(text.clone());
                }
                if name == "warning" {
                    self.lack(&text);
                }
                if name == "again" {
                    self.again = Some(text.clone());
                }
                if self.log.len() >= 40 {
                    self.log.pop_front();
                }
                self.log.push_back(format!("{name}: {text}"));
            }
        }
    }
    /// What the engine only wrote into the console: a player of the app has none. A file that is missing altogether
    /// is only a warning there, as a page would tell its player in another way.
    pub fn listen(&mut self) {
        for said in stand::console::take_said() {
            self.lack(&said);
        }
    }
    fn lack(&mut self, said: &str) {
        if let Some(file) = file_of(said)
            && !self.lacks.contains(&file)
        {
            self.log.push_back(format!("can't read: {said}"));
            self.lacks.push(file);
        }
    }
    pub fn is_done(&self, id: u32) -> bool {
        self.done.contains(&id)
    }
}

impl Player {
    pub fn new(steps: &[Step]) -> Player {
        let now = Instant::now();
        Player {
            steps: steps.iter().cloned().collect(),
            waits: Waits::Nothing,
            since: now,
            told: now,
            began: now,
            asked: 0,
            is_still: false,
            size: None,
            frames: (0.0, now),
            window: None,
            turns: false,
            lines: None,
            records: None,
        }
    }

    /// True once all is done.
    pub fn go_on(&mut self, s: &mut Scene, mut front: Option<&mut Front>) -> Result<bool, String> {
        let (engine, canvas, heard) = (s.engine, s.canvas, s.heard);
        if let (Some(e), None) = (&heard.error, &front) {
            return Err(e.clone());
        }
        let has_failed = front.as_ref().is_some_and(|f| f.has_failed());
        loop {
            match &self.waits {
                Waits::Nothing => {}
                Waits::Until(t) if *t <= Instant::now() => {}
                Waits::Request if heard.is_done(self.asked) => {
                    let s = self.since.elapsed().as_secs_f64();
                    println!("there after {s:.2} s");
                }
                Waits::Flight(_) if heard.is_done(self.asked) => {
                    println!("flown in {:.2} s", self.since.elapsed().as_secs_f64());
                }
                Waits::Flight(until) if *until <= Instant::now() => {
                    return Err("the flight doesn't end".into());
                }
                // The engine has stopped, and the player reads why.
                Waits::Shot(to, _) if has_failed && self.since.elapsed() > NO_PICTURE => {
                    let shot = canvas.shoot_what_lies_over()?;
                    save(&shot, to)?;
                    println!("{} has no world, only what lies over it", to.display());
                }
                Waits::Shot(to, from) => match from.try_recv() {
                    Ok(shot) => {
                        save(&shot, to)?;
                        println!("{} is {} x {}", to.display(), shot.width, shot.height);
                    }
                    Err(_) if self.since.elapsed() < PATIENCE => return Ok(false),
                    Err(_) => return Err("no picture came".into()),
                },
                Waits::Request if self.since.elapsed() > PATIENCE => {
                    let s = PATIENCE.as_secs();
                    self.say(engine);
                    return Err(format!("the engine didn't get there in {s} s"));
                }
                Waits::Request if self.told.elapsed() > TELLS => {
                    self.told = Instant::now();
                    println!("{}", waits_for(engine, self.since.elapsed()));
                    return Ok(false);
                }
                _ => return Ok(false),
            }
            (self.waits, self.since) = (Waits::Nothing, Instant::now());
            if self.records.is_some() {
                return Ok(false);
            }
            let Some(step) = self.steps.pop_front() else {
                let Some((lines, owes)) = &mut self.lines else {
                    return Ok(true);
                };
                if std::mem::take(owes) {
                    println!("done");
                }
                match lines.try_recv() {
                    Ok(line) => {
                        self.steps.extend(steps(&line)?);
                        *owes = true;
                        continue;
                    }
                    Err(TryRecvError::Empty) => return Ok(false),
                    Err(TryRecvError::Disconnected) => return Ok(true),
                }
            };
            match step {
                Step::Key(code, down, up) => {
                    let mut press = |is_down: bool| {
                        let is_taken = match &mut front {
                            Some(f) => f.key(s, &code, is_down, false, None),
                            None => false,
                        };
                        if !is_taken || !is_down {
                            engine.key(&code, is_down);
                        }
                    };
                    if down {
                        press(true);
                    }
                    if up {
                        press(false);
                    }
                }
                Step::Wait(s) => {
                    self.waits = Waits::Until(self.since + Duration::from_secs_f64(s.max(0.0)));
                }
                Step::Tap(at) => {
                    if let Some(f) = &mut front {
                        f.moved(at);
                        f.button(s, true);
                        f.button(s, false);
                    }
                }
                Step::Type(text) => {
                    for c in text.chars() {
                        if let Some(f) = &mut front {
                            f.key(s, "", true, false, Some(&c.to_string()));
                        }
                    }
                }
                Step::Call(name) => {
                    println!("called {}", engine.call_me(&name).unwrap_or_default());
                }
                Step::Look(x, y) => engine.look(x, y),
                Step::Go(pose) => {
                    self.asked += 1;
                    println!("goes to cell {:.0} {:.0}", pose[1], pose[2]);
                    engine.go(self.asked, &pose);
                    (self.waits, self.told) = (Waits::Request, Instant::now());
                }
                Step::Still => {
                    self.is_still = true;
                    self.test(engine);
                }
                Step::Size(size) => {
                    self.size = Some(size);
                    self.test(engine);
                }
                Step::Shot(to) => self.waits = Waits::Shot(to, canvas.shoot()),
                Step::Hero => println!("on foot now: {}", engine.next_hero()),
                Step::Say => self.say(engine),
                Step::Me => {
                    let points = s.size.map(|v| f64::from(v) / s.scale);
                    let at = engine
                        .pose()
                        .map(|p| p.map(|v| (v * 1000.0).round() / 1000.0));
                    println!(
                        "me: at {:?}, {} on foot, {}, called {}, mouse {}, music {}, numbers {}, window {} x {} points",
                        at.map_or(vec![], |a| a[1..].to_vec()),
                        engine.who(),
                        if engine.now(Now::Way) == 2.0 {
                            "walks"
                        } else {
                            "flies"
                        },
                        s.saved.name,
                        s.saved.mouse,
                        s.saved.music,
                        s.saved.numbers,
                        points[0],
                        points[1],
                    );
                }
                Step::Window(size) => self.window = Some(size),
                Step::Tell => println!("tell {}", tell(s, front.as_deref())),
                Step::Wheel(by) => {
                    if let Some(f) = &mut front {
                        f.wheel([0.0, by]);
                    }
                }
                Step::Music(to) => self.records = Some(to),
                Step::Listen => {
                    let (to, from) = channel();
                    std::thread::spawn(move || {
                        std::io::stdin()
                            .lines()
                            .map_while(Result::ok)
                            .try_for_each(|l| to.send(l))
                    });
                    self.lines = Some((from, true));
                }
                Step::Full => self.turns = true,
                Step::Hang => s.canvas.hang(),
                Step::Fly(file) => {
                    let (poses, laps, seconds) = path(&file)?;
                    self.asked += 1;
                    engine.play(self.asked, &poses, laps, seconds);
                    let all = PATIENCE + Duration::from_secs_f64((laps * seconds).max(0.0));
                    self.waits = Waits::Flight(Instant::now() + all);
                }
                Step::Shown => println!("{}", crate::screen::report()),
            }
        }
    }

    fn test(&mut self, engine: &Engine) {
        self.asked += 1;
        engine.test(self.asked, self.is_still, self.size);
        self.waits = Waits::Request;
    }

    fn say(&mut self, engine: &Engine) {
        let n = |n| engine.now(n);
        let (frames, now) = (n(Now::Frames), Instant::now());
        let new = frames - self.frames.0;
        let rate = new / (now - self.frames.1).as_secs_f64();
        let rows = engine.frames((new as usize).min(frame::ROWS / 2));
        let (cpu, card) = (spread(&rows, frame::CPU), spread(&rows, frame::GPU));
        let parts = [frame::CULL, frame::MAIN, frame::BLOOM, frame::TONE];
        let parts = parts.map(|p| spread(&rows, p)).join(", ");
        // They are known once the card has drawn the frame.
        let counted = rows.iter().rev().map(|r| r[frame::TRIANGLES]);
        let millions = counted.into_iter().find(|t| *t > 0.0).unwrap_or(0.0) / 1e6;
        let mut gaps = rows.clone();
        for i in (1..gaps.len()).rev() {
            gaps[i][frame::RAF] -= gaps[i - 1][frame::RAF];
        }
        let gaps = spread(gaps.get(1..).unwrap_or_default(), frame::RAF);
        // From handing the picture over until the card says that it is done.
        let mut waits = rows.clone();
        waits.retain(|r| r[frame::DONE] > 0.0 && r[frame::SUBMIT] > 0.0);
        waits
            .iter_mut()
            .for_each(|r| r[frame::DONE] -= r[frame::SUBMIT]);
        let done = spread(&waits, frame::DONE);
        self.frames = (frames, now);
        println!(
            "{:.1} s: state {}, {frames} frames, {rate:.0} a second, {gaps} ms apart, {}x{}, at {:.1} {:.1} {:.1}, \
             {:.1} above the ground, speed {:.1}, way {}, processor {cpu} ms, card {card} ms (cull, main, bloom, tone: {parts}), done \
             after {done} ms, \
             {millions:.2} M triangles, \
             {} shaders ready, {} failed, {} errors, {} losses, \
             body {}, could fly at {:.0} ms, {} others, {} live here, in {}, waits for {}, {:.1} MB loaded, \
             picture {:.0}%, at the least {:.0}%",
            self.began.elapsed().as_secs_f64(),
            n(Now::State),
            n(Now::Width),
            n(Now::Height),
            n(Now::WorldX),
            n(Now::WorldY),
            n(Now::WorldZ),
            n(Now::HeightAbove),
            n(Now::Speed),
            n(Now::Way),
            n(Now::Ready),
            n(Now::Failed),
            n(Now::GpuErrors),
            n(Now::DeviceLosses),
            engine.hero(),
            n(Now::FliesAt),
            n(Now::Others),
            n(Now::Bots),
            engine.place().map_or(String::new(), |p| p.kind),
            engine.hint().unwrap_or("nothing"),
            stand::fetched() as f64 / 1e6,
            n(Now::Picture) * 100.0,
            n(Now::PictureLowest) * 100.0,
        );
        let l = client::native::loading();
        println!(
            "loading took {:.3} ms of a picture, {:.2} at most, over its limit in {} of {}",
            l.all / l.pictures.max(1) as f64,
            l.worst,
            l.over,
            l.pictures,
        );
        // What would have to be cut into smaller pieces.
        for p in client::native::pieces() {
            println!(
                "  {:>6} x {:<16} {:.3} ms, {:.2} at most",
                p.count,
                p.name,
                p.all / p.count as f64,
                p.worst,
            );
        }
    }
}

/// How things stand, for a check that drives this program.
fn tell(s: &Scene, front: Option<&Front>) -> serde_json::Value {
    let n = |n| s.engine.now(n);
    let place = s.engine.place();
    serde_json::json!({
        "kind": place.map(|p| p.kind),
        "at": [n(Now::WorldX), n(Now::WorldY), n(Now::WorldZ)],
        "heading": n(Now::Heading),
        "way": n(Now::Way),
        "speed": n(Now::Speed),
        // By the page's names for them, see `progress` in `client::page`: one film is judged by both.
        "cell": [n(Now::CellX), n(Now::CellZ)],
        "stands": n(Now::Stands),
        "rides": n(Now::Rides),
        "horse": n(Now::Horse),
        "rescued": n(Now::WalkRescued),
        "pushed": n(Now::Pushed),
        "clock": n(Now::Clock),
        "others": n(Now::Others),
        "bots": n(Now::Bots),
        "picture": n(Now::Frames),
        "can_fly": n(Now::CanFly) == 1.0,
        "hero": s.engine.hero(),
        "who": s.engine.who(),
        "hint": s.engine.hint(),
        "full": s.is_full,
        "numbers": s.saved.numbers,
        "mouse": s.saved.mouse,
        "music": s.saved.music,
        "name": s.saved.name,
        "chosen_hero": s.saved.hero,
        "front": front.map(Front::tell),
    })
}

/// A column's middle and what one frame in a hundred is over. Below 0 stands for unknown.
fn spread(rows: &[FrameRow], column: usize) -> String {
    let mut all: Vec<f64> = rows
        .iter()
        .map(|r| r[column])
        .filter(|v| *v >= 0.0)
        .collect();
    all.sort_by(f64::total_cmp);
    let at = |part: usize| all.get(all.len() * part / 100);
    match (at(50), at(99)) {
        (Some(half), Some(most)) => format!("{half:.2} ({most:.2})"),
        _ => "unknown".into(),
    }
}

fn save(shot: &Shot, to: &Path) -> Result<(), String> {
    let text = |e: &dyn std::fmt::Display| format!("{}: {e}", to.display());
    let file = File::create(to).map_err(|e| text(&e))?;
    let mut png = png::Encoder::new(BufWriter::new(file), shot.width, shot.height);
    png.set_color(png::ColorType::Rgba);
    png.set_depth(png::BitDepth::Eight);
    let mut png = png.write_header().map_err(|e| text(&e))?;
    png.write_image_data(&shot.pixels).map_err(|e| text(&e))
}

/// Gives the card back before the program ends. If the drawing thread hangs this may never come back.
pub fn leave(engine: &Engine) {
    engine.leave();
    let until = Instant::now() + CARD;
    // Rings now and then, so that it is looked at.
    while engine.now(Now::Gone) == 0.0 && Instant::now() < until {
        std::thread::sleep(Duration::from_millis(5));
    }
}

/// Which zones the world has, for the menu and the map.
pub fn lands(a: &Asked) -> Lands {
    let world = a.query.split('&').find_map(|o| o.strip_prefix("world="));
    let world = world.unwrap_or("world");
    let read = |end: &str| {
        let file = stand::path_of(&format!("{world}.{end}"))?;
        // As it goes online it is packed.
        client::pieces::unpacked(std::fs::read(file).ok()?).ok()
    };
    let text = |end| read(end).and_then(|t| String::from_utf8(t).ok()).unwrap_or_default();
    lands::learn(&text("traits"), &text("map"));
    let lands = read("wsworld").and_then(|f| Lands::read(&f));
    lands.unwrap_or_default()
}

fn pixels(points: [f64; 2], scale: f64) -> [u32; 2] {
    points.map(|v| (v * scale).round().clamp(16.0, 8192.0) as u32)
}

/// Without a window.
pub fn unseen(a: &Asked, steps: &[Step]) -> Result<(), String> {
    let canvas: Arc<Canvas> = Canvas::new(
        None,
        a.size,
        Duration::from_nanos(1_000_000_000 / u64::from(a.rate)),
    );
    let heard = Rc::new(RefCell::new(Heard::default()));
    let (mut shelf, mut saved) = Shelf::open(a.saved.clone());
    let mut size = saved.window.map_or(a.size, |w| pixels(w.size, a.scale));
    let begin = |query: &str, size: [u32; 2], saved: &mut Saved| {
        // What the one before it said counts no more.
        *heard.borrow_mut() = Heard::default();
        let h = heard.clone();
        let hear = move |s| h.borrow_mut().hear(s);
        let query = query.to_string() + &saved.options();
        let engine = Engine::start(&canvas, size, &query, &saved.before(), hear)?;
        engine.resize(size, a.scale);
        if a.saved.is_some() {
            saved.tell(&engine);
        }
        Ok::<_, String>(engine)
    };
    let mut engine = begin(&a.query, size, &mut saved)?;
    let mut losses = Losses::default();
    let mut front = a.menu.then(|| Front::new(lands(a), &saved, None));
    let mut player = Player::new(steps);
    // Only when somebody asks for a loudness: unpacking takes time.
    let mut music = a
        .volume
        .filter(|v| *v > 0.0)
        .and_then(|v| Music::in_memory(&a.data, v));
    if let Some(v) = a.volume {
        saved.music = v;
    }
    let done = loop {
        stand::pump();
        canvas.set_dark(engine.is_dark());
        if saved.heed(&mut heard.borrow_mut(), &engine) {
            shelf.hurry();
        }
        let now = Instant::now();
        if shelf.is_due(now) {
            if front.as_ref().is_none_or(Front::is_in_world) {
                saved.look(&engine);
            }
            shelf.keep(now, &saved);
        }
        let verdict = losses.judge(&mut heard.borrow_mut(), &engine, true);
        let mut is_anew = false;
        if let Some(Verdict::Anew(says)) = &verdict {
            eprintln!("app: a new engine: {says}");
            is_anew = true;
        }
        let said = heard.borrow();
        let mut scene = Scene {
            engine: &engine,
            canvas: &canvas,
            saved: &mut saved,
            heard: &said,
            size,
            scale: a.scale,
            is_full: false,
        };
        if let Some(f) = &mut front {
            let was = scene.saved.clone();
            for ask in f.go_on(&mut scene, true) {
                println!("asks for {ask:?}");
                is_anew |= matches!(ask, Ask::Restart);
            }
            scene.saved.tell_new(&was, &engine);
            if let (Some(Verdict::Failed(e)), false) = (&verdict, f.has_failed()) {
                eprintln!("app: {e}");
                let report = f.report(e, &scene);
                f.fail(e, report);
            }
        }
        if let Some(m) = &mut music {
            m.set_volume(scene.saved.music);
            if let Some(loud) = front.as_ref().map_or(Some(1.0), Front::loudness) {
                m.go_on(now, engine.place().as_ref(), true, loud);
            }
        }
        if let Some(to) = player.records.take() {
            let m = music.as_mut().ok_or("no music without --volume")?;
            m.write_down(&to)?;
        }
        if is_anew {
            drop(said);
            if front.as_ref().is_none_or(Front::is_in_world) {
                saved.look(&engine);
            }
            engine.end();
            saved.heed(&mut heard.borrow_mut(), &engine);
            saved.starting = None;
            // A test's own losses of the card were for the engine before this one.
            engine = begin(&without_losses(&a.query), size, &mut saved)?;
            if let Some(f) = &mut front {
                f.restarted(&saved);
            }
            continue;
        }
        let went = player.go_on(&mut scene, front.as_mut());
        if let Some(points) = player.window.take() {
            size = pixels(points, a.scale);
            engine.resize(size, a.scale);
            let at = [0.0; 2];
            saved.window = Some(Frame { at, size: points });
        }
        match went {
            Ok(false) => std::thread::sleep(Duration::from_millis(2)),
            Ok(true) => break Ok(()),
            Err(e) => break Err(e),
        }
    };
    if front.as_ref().is_none_or(Front::is_in_world) {
        saved.look(&engine);
    }
    saved.starting = None;
    if let Err(e) = &done {
        eprintln!("app: {e}");
    }
    quit(done.is_err().into(), || {
        shelf.end(&saved);
        leave(&engine);
    })
}
