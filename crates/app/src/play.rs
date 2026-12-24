//! Steps that a test has the player do, and pictures of what they lead to. Everything but the window is
//! the same as in play.

use std::cell::RefCell;
use std::collections::VecDeque;
use std::fs::File;
use std::io::BufWriter;
use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::sync::Arc;
use std::sync::mpsc::Receiver;
use std::time::{Duration, Instant};

use client::native::{Engine, Said};
use client::report::{FrameRow, Now, frame};
use stand::{Canvas, Shot};

use crate::Asked;
use crate::saved::Shelf;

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
    /// `hero`: the next one
    Hero,
    /// `still`: from now on wind, water and light stand still
    Still,
    /// `size:0.85`: from now on the world is drawn that large each way, and not as large as the card can
    Size(f64),
    /// `say`: a line of numbers
    Say,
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
        "hero" => Step::Hero,
        "still" => Step::Still,
        "size" => Step::Size(with.parse().ok()?),
        "say" => Step::Say,
        "shown" => Step::Shown,
        _ => return None,
    })
}

/// For so long at most a step may wait for the engine.
const PATIENCE: Duration = Duration::from_secs(120);

/// Does one step after another, a little in each round, so that a window's loop can drive it too.
pub struct Player {
    steps: VecDeque<Step>,
    waits: Waits,
    since: Instant,
    began: Instant,
    asked: u32,
    is_still: bool,
    size: Option<f64>,
    frames: (f64, Instant),
}
enum Waits {
    Nothing,
    Until(Instant),
    Request,
    Shot(PathBuf, Receiver<Shot>),
}

/// What the engine has said so far.
#[derive(Default)]
pub struct Heard {
    pub error: Option<String>,
    done: Vec<u32>,
}
impl Heard {
    pub fn hear(&mut self, s: Said) {
        match s {
            Said::Error(e) => {
                self.error.get_or_insert(e);
            }
            Said::Done(id) => self.done.push(id),
            // Long, and for reports.
            Said::Word(name, _) if ["machine", "zones", "known"].contains(&&name[..]) => {}
            Said::Word(name, text) => println!("{name}: {text}"),
        }
    }
}

impl Player {
    pub fn new(steps: &[Step]) -> Player {
        let now = Instant::now();
        Player {
            steps: steps.iter().cloned().collect(),
            waits: Waits::Nothing,
            since: now,
            began: now,
            asked: 0,
            is_still: false,
            size: None,
            frames: (0.0, now),
        }
    }

    /// True once all is done.
    pub fn go_on(
        &mut self,
        engine: &Engine,
        canvas: &Canvas,
        heard: &Heard,
    ) -> Result<bool, String> {
        if let Some(e) = &heard.error {
            return Err(e.clone());
        }
        loop {
            match &self.waits {
                Waits::Nothing => {}
                Waits::Until(t) if *t <= Instant::now() => {}
                Waits::Request if heard.done.contains(&self.asked) => {
                    let s = self.since.elapsed().as_secs_f64();
                    println!("there after {s:.2} s");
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
                _ => return Ok(false),
            }
            (self.waits, self.since) = (Waits::Nothing, Instant::now());
            let Some(step) = self.steps.pop_front() else {
                return Ok(true);
            };
            match step {
                Step::Key(code, down, up) => {
                    if down {
                        engine.key(&code, true);
                    }
                    if up {
                        engine.key(&code, false);
                    }
                }
                Step::Wait(s) => {
                    self.waits = Waits::Until(self.since + Duration::from_secs_f64(s.max(0.0)));
                }
                Step::Look(x, y) => engine.look(x, y),
                Step::Go(pose) => {
                    self.asked += 1;
                    engine.go(self.asked, &pose);
                    self.waits = Waits::Request;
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
             body {}, could fly at {:.0} ms, {} others, in {}, waits for {}, {:.1} MB loaded",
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
            engine.place().map_or(String::new(), |p| p.kind),
            engine.hint().unwrap_or("nothing"),
            stand::fetched() as f64 / 1e6,
        );
    }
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

/// Gives the card back before the program ends.
pub fn leave(engine: &Engine) {
    engine.leave();
    let until = Instant::now() + Duration::from_secs(1);
    // Rings now and then, so that it is looked at.
    while engine.now(Now::Gone) == 0.0 && Instant::now() < until {
        std::thread::sleep(Duration::from_millis(5));
    }
}

/// Without a window.
pub fn unseen(a: &Asked, steps: &[Step]) -> Result<(), String> {
    let canvas: Arc<Canvas> = Canvas::new(None, a.size, Duration::from_nanos(1_000_000_000 / 60));
    let heard = Rc::new(RefCell::new(Heard::default()));
    let h = heard.clone();
    let (mut shelf, mut saved) = Shelf::open(a.saved.clone());
    let query = a.query.clone() + &saved.options();
    let engine = Engine::start(&canvas, a.size, &query, move |s| h.borrow_mut().hear(s))?;
    if a.saved.is_some() {
        saved.tell(&engine);
    }
    let mut player = Player::new(steps);
    let done = loop {
        stand::pump();
        canvas.set_dark(engine.is_dark());
        let now = Instant::now();
        if shelf.is_due(now) {
            saved.look(&engine);
            shelf.keep(now, &saved);
        }
        match player.go_on(&engine, &canvas, &heard.borrow()) {
            Ok(false) => std::thread::sleep(Duration::from_millis(2)),
            Ok(true) => break Ok(()),
            Err(e) => break Err(e),
        }
    };
    saved.look(&engine);
    shelf.end(&saved);
    leave(&engine);
    done
}
