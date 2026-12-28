//! What lies over the picture, and what it does to the engine: the menu at the start and in the pause, the
//! map, the way from one zone to another behind a still picture, the camera's flight by itself, and the
//! small things in flight. `web/menu.js` does the same for the page, in the same order and in the same times.
//!
//! What is there in flight is painted into the engine's own picture. The menu lies on a sheet of glass
//! before it, which is there before the engine is and stays when the engine is gone. Without a window all of
//! it goes into the picture, so that a test can see it.

use std::time::{Duration, Instant};

use client::flight::Pose;
use client::native::Engine;
use client::report::{self, Now, frame};
use egui::{
    Align2, Color32, Context, Event, Key, Modifiers, Pos2, RawInput, Rect, Ui, Vec2, ViewportId,
    pos2, vec2,
};
use stand::{Canvas, Drawing, Glass};

use crate::lands::{self, CELL, Cell, Flight, Lands};
use crate::look::{self, Face, PLAIN, Pictures, TEXT, Type, glass};
use crate::map::{Big, Me, Small, Wish};
use crate::menu::{self, Act, CARDS, Facts, Menu, Trouble};
use crate::music::QUIET;
use crate::play::Heard;
use crate::saved::{Saved, WHOLE};
use crate::talk::Talk;

/// One picture fades into the next.
const SWAP: Duration = Duration::from_millis(450);
/// The still picture stays until the engine's own is sharp within 100 m, and no longer than this if there is ground to stand on.
const COVER_MOST: Duration = Duration::from_secs(10);
/// And than this without.
const GROUND_MOST: Duration = Duration::from_secs(30);
/// If the ground there has yet to come, it says so after this.
const GROUND_NOTE: Duration = Duration::from_millis(2500);
/// A new engine may take longer.
const START_MOST: Duration = Duration::from_secs(120);
const NOTE: Duration = Duration::from_millis(1600);
/// After N or F, until the engine has taken it.
const WAY_MOST: Duration = Duration::from_millis(500);
/// In flight the small map is drawn so often, and the numbers are read so often.
const HUD: Duration = Duration::from_micros(16_000);
const NUMBERS: Duration = Duration::from_millis(250);
/// `Now::Way`.
const NOCLIP: u32 = 0;
const WALKING: u32 = 2;
/// Requests with these numbers are ours. A test counts from 1.
const OURS: u32 = 1 << 20;

/// What only the window can do.
#[derive(Debug, PartialEq)]
pub enum Ask {
    /// The mouse belongs to the engine, or to the menu.
    Capture(bool),
    Full(bool),
    Copy(String),
    /// A new engine, where one is now.
    Restart,
    Quit,
}

/// What it works on.
pub struct Scene<'a> {
    pub engine: &'a Engine,
    pub canvas: &'a Canvas,
    pub saved: &'a mut Saved,
    pub heard: &'a Heard,
    /// The window in pixels, and how many of them make a point.
    pub size: [u32; 2],
    pub scale: f64,
    pub is_full: bool,
}
impl Scene<'_> {
    fn is(&self, n: Now) -> bool {
        self.engine.now(n) == 1.0
    }
    fn way(&self) -> u32 {
        self.engine.now(Now::Way) as u32
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum Mode {
    Title,
    /// Behind the still picture, on the way to somewhere.
    Arriving,
    Flying,
    Paused,
    Touring,
    Map,
}
#[derive(Clone, Copy, PartialEq)]
enum Then {
    Title,
    Fly,
    Tour,
}
#[derive(Clone, Copy, PartialEq)]
enum Step {
    Cover,
    Come,
    Uncover,
}
struct Arrival {
    /// None: the engine itself knows where.
    pose: Option<Pose>,
    then: Then,
    /// The key that gives back the way one had.
    after: Option<&'static str>,
    step: Step,
    since: Instant,
    id: u32,
    /// The ground there wasn't here.
    lacks: bool,
}
#[derive(Clone, Copy, PartialEq)]
enum Waits {
    Play,
    Tour,
}

/// The still pictures, one over the other.
struct Art {
    now: Option<String>,
    before: Option<String>,
    since: Instant,
    /// The engine's own picture is seen, or comes to be, since then.
    live: (bool, Instant),
}
impl Art {
    fn still(&mut self, kind: &str, now: Instant) {
        if self.now.as_deref() != Some(kind) {
            self.before = self.now.replace(kind.into());
            self.since = now;
        }
    }
    fn go_live(&mut self, on: bool, now: Instant) {
        if self.live.0 != on {
            self.live = (on, now);
        }
    }
    /// How much of the engine's picture it hides.
    fn cover(&self, now: Instant) -> f32 {
        let part = part(self.live.1, now);
        if self.live.0 { 1.0 - part } else { part }
    }
}
fn part(since: Instant, now: Instant) -> f32 {
    (now.saturating_duration_since(since).as_secs_f32() / SWAP.as_secs_f32()).min(1.0)
}

/// Shapes of one maker, and where they go.
struct Sheet {
    ctx: Context,
    pics: Pictures,
    layer: usize,
    glass: Option<Glass>,
    /// Something is seen of it.
    shows: bool,
}
impl Sheet {
    fn new(layer: usize, glass: Option<Glass>) -> Sheet {
        Sheet {
            ctx: look::context(),
            pics: Pictures::default(),
            layer,
            glass,
            shows: false,
        }
    }
    /// Returns when it wants to be drawn again, what it wants copied, and the mouse's look.
    fn draw(
        &mut self,
        mut input: RawInput,
        s: &Scene,
        mut f: impl FnMut(&mut Ui, &mut Pictures),
    ) -> (Duration, Option<String>, egui::CursorIcon) {
        let scale = s.scale as f32;
        let points = Vec2::from(s.size.map(|v| v as f32 / scale));
        input.screen_rect = Some(Rect::from_min_size(Pos2::ZERO, points));
        input.focused = true;
        input.max_texture_side = Some(8192);
        let view = input.viewports.entry(ViewportId::ROOT).or_default();
        view.native_pixels_per_point = Some(scale);
        let mut out = self.ctx.run_ui(input, |ui| f(ui, &mut self.pics));
        let again = out.viewport_output.get(&ViewportId::ROOT);
        let again = again.map_or(Duration::MAX, |v| v.repaint_delay);
        let commands = std::mem::take(&mut out.platform_output.commands);
        let copied = commands.into_iter().find_map(|c| match c {
            egui::OutputCommand::CopyText(t) => Some(t),
            _ => None,
        });
        let cursor = out.platform_output.cursor_icon;
        let drawing = look::drawing(&self.ctx, out, s.size);
        match &mut self.glass {
            Some(g) => g.show(drawing, s.size),
            None => s.canvas.lay(self.layer, drawing),
        }
        self.shows = true;
        (again, copied, cursor)
    }
    fn hide(&mut self, canvas: &Canvas) {
        if std::mem::take(&mut self.shows) && self.glass.is_none() {
            canvas.lay(self.layer, Drawing::default());
        }
    }
}

/// So long after a key it is clear what came of it, and so long one reads why nothing did.
const WHY: Duration = Duration::from_millis(150);
const WHY_STAYS: Duration = Duration::from_secs(5);
/// If nothing at all comes for so long at the start, nothing will.
const SILENT: Duration = Duration::from_secs(60);
pub fn silent() -> String {
    format!("nothing new has come for {} seconds", SILENT.as_secs())
}

pub struct Front {
    began: Instant,
    over: Sheet,
    hud: Sheet,
    input: Vec<Event>,
    held: Modifiers,
    arrows: Vec<[i32; 2]>,
    is_escape: bool,
    by_keys: bool,
    pointer: Pos2,
    pub cursor: egui::CursorIcon,

    mode: Mode,
    menu: Menu,
    big: Big,
    small: Small,
    lands: Lands,
    art: Art,
    arrival: Option<Arrival>,
    flight: Option<Flight>,
    waits: Option<Waits>,
    trouble: Option<Trouble>,
    asks: Vec<Ask>,
    /// One could fly, once.
    is_ready: bool,
    /// All of the world is there, and nobody could be shown on foot.
    is_whole: bool,
    no_hero: bool,
    /// Somebody has pressed something.
    is_touched: bool,
    /// How much had come, and when that last grew.
    came: (f64, Instant),
    share: f32,
    /// The camera is where the engine put it at the start.
    at_start: bool,
    /// It goes to and fro behind the title.
    drifts: bool,
    /// The number of the last request, and of the tour.
    asked: u32,
    tour: u32,
    /// One line at the top, and until when.
    note: Option<(String, Instant)>,
    /// What stays there while nothing else does: a part of the world can't be read.
    lacks: Option<String>,
    /// The way before N or F, and since when somebody looks for a new one.
    was: Option<(u32, Instant)>,
    /// Somebody was told that the world ends. Once is enough.
    at_end: bool,
    /// When it is looked why a key changed nothing.
    why_at: Option<Instant>,
    /// When the menu and the small things in flight are to be drawn again.
    next: Instant,
    next_hud: Instant,
    numbers: (String, Instant),
    hud_was: Option<HudKey>,
    talk: Talk,
}
type HudKey = (
    [i64; 3],
    i32,
    bool,
    String,
    Option<String>,
    Option<&'static str>,
    [u32; 2],
    // How much of a line is there, and which.
    Option<(usize, String)>,
);

impl Front {
    /// `lands` may be empty: then there is neither map nor cards.
    pub fn new(lands: Lands, saved: &Saved, glass: Option<Glass>) -> Front {
        let now = Instant::now();
        let long_ago = now.checked_sub(SWAP).unwrap_or(now);
        let mut menu = Menu::default();
        menu.fill(lands.row([0, 0], CARDS));
        let mut kind = None;
        match saved.at {
            Some(at) => kind = lands.at([at[0] as i32, at[1] as i32]).map(String::from),
            None => menu.chosen = menu::first_card(&menu.row),
        }
        menu.open();
        let kind = kind.or(menu.chosen.clone()).unwrap_or(lands::home().into());
        Front {
            began: now,
            over: Sheet::new(1, glass),
            hud: Sheet::new(0, None),
            input: Vec::new(),
            held: Modifiers::NONE,
            arrows: Vec::new(),
            is_escape: false,
            by_keys: false,
            pointer: Pos2::ZERO,
            cursor: egui::CursorIcon::Default,
            mode: Mode::Title,
            menu,
            big: Big::default(),
            small: Small::default(),
            lands,
            art: Art {
                now: Some(kind),
                before: None,
                since: long_ago,
                live: (false, long_ago),
            },
            arrival: None,
            flight: None,
            waits: None,
            trouble: None,
            asks: Vec::new(),
            is_ready: false,
            is_whole: false,
            no_hero: false,
            is_touched: false,
            came: (0.0, now),
            share: 0.0,
            at_start: saved.at.is_none(),
            drifts: false,
            asked: OURS,
            tour: 0,
            note: None,
            lacks: None,
            was: None,
            at_end: false,
            why_at: None,
            next: now,
            next_hud: now,
            numbers: (String::new(), long_ago),
            hud_was: None,
            talk: Talk::default(),
        }
    }

    /// For checks: what is open, what it says, and which cards there are.
    pub fn tell(&self) -> serde_json::Value {
        serde_json::json!({
            "mode": format!("{:?}", self.mode),
            "note": self.line(),
            "ready": self.is_ready,
            "trouble": self.trouble.as_ref().map(Trouble::title),
            "cards": self.menu.row,
            "chosen": self.menu.chosen,
        })
    }

    /// Something lies over the whole picture, and has keys and mouse.
    pub fn is_open(&self) -> bool {
        self.trouble.is_some() || !matches!(self.mode, Mode::Flying | Mode::Touring)
    }
    /// The player is in the world, and where they are is theirs.
    pub fn is_in_world(&self) -> bool {
        self.trouble.is_none() && matches!(self.mode, Mode::Flying | Mode::Paused | Mode::Map)
    }
    /// How loud the music is of what the player has set, from 0 to 1. None: it stays as it is, and begins only
    /// once somebody has pressed something, as in the page.
    pub fn loudness(&self) -> Option<f32> {
        (self.is_touched && self.is_ready).then_some(match self.mode {
            _ if self.trouble.is_some() => 0.0,
            Mode::Flying | Mode::Touring => 1.0,
            _ => QUIET,
        })
    }

    // What comes in.

    pub fn held(&mut self, m: Modifiers) {
        self.held = m;
        self.input.push(Event::ModifiersChanged(m));
    }
    /// `code` is the key's name in a browser. True if the engine isn't to hear it.
    pub fn key(
        &mut self,
        s: &mut Scene,
        code: &str,
        is_down: bool,
        is_again: bool,
        text: Option<&str>,
    ) -> bool {
        if self.is_open() {
            self.feed(code, is_down, is_again, text);
            return self.trouble.is_some() || self.mode != Mode::Arriving;
        }
        if !is_down || is_again {
            return false;
        }
        if self.talk.is_open() {
            match code {
                "Escape" => {
                    s.engine.key("Hush", true);
                    return true;
                }
                // The first press shows the whole line, and the next one goes on.
                "KeyE" | "Enter" if self.talk.hurry(Instant::now()) => return true,
                "KeyE" | "Enter" if self.talk.asks() => return true,
                _ if self.talk.answer(code).is_some() => {
                    // Before all is said, the press only shows the rest.
                    if let Some(key) = self.talk.answer(code).filter(|_| !self.talk.hurry(Instant::now())) {
                        s.engine.key(&key, true);
                    }
                    return true;
                }
                "Enter" => {
                    s.engine.key("KeyE", true);
                    s.engine.key("KeyE", false);
                    return true;
                }
                _ => {}
            }
        }
        match (self.mode, code) {
            (Mode::Touring, _) => {
                self.end_tour(s);
                if code == "Escape" {
                    self.pause(s);
                }
                return true;
            }
            (_, "Escape") => self.pause(s),
            (_, "KeyM") => self.open_map(s),
            (_, "KeyP") => self.fly_by_itself(s),
            (_, "KeyN" | "KeyF" | "KeyB" | "KeyH") => {
                let now = Instant::now();
                self.why_at = Some(now + WHY);
                if matches!(code, "KeyN" | "KeyF") {
                    self.was = Some((s.way(), now));
                }
                return false;
            }
            _ => return false,
        }
        true
    }
    fn feed(&mut self, code: &str, is_down: bool, is_again: bool, text: Option<&str>) {
        if is_down {
            (self.by_keys, self.is_touched) = (true, true);
        }
        let writes = self.menu.is_writing();
        let is_menu = self.trouble.is_none() && self.mode != Mode::Map;
        let arrow = match code {
            "ArrowLeft" => Some([-1, 0]),
            "ArrowRight" => Some([1, 0]),
            "ArrowUp" => Some([0, -1]),
            "ArrowDown" => Some([0, 1]),
            _ => None,
        };
        if let (Some(a), true) = (arrow, is_menu) {
            if is_down {
                self.arrows.push(a);
            }
            // egui has ways of its own to go from one to the next. Only a line of text needs these.
            if !writes {
                return;
            }
        }
        if code == "Escape" && is_menu {
            self.is_escape |= is_down && !is_again;
            return;
        }
        if is_down && self.held.command {
            match code {
                "KeyV" => self.input.push(Event::Paste(crate::window::pasted())),
                "KeyC" => self.input.push(Event::Copy),
                "KeyX" => self.input.push(Event::Cut),
                _ => {}
            }
        }
        // Enter held down isn't many clicks.
        if is_again && code == "Enter" {
            return;
        }
        if let Some(key) = key_of(code) {
            self.input.push(Event::Key {
                key,
                physical_key: None,
                pressed: is_down,
                repeat: is_again,
                modifiers: self.held,
            });
        }
        if let (true, false, Some(t)) = (is_down, self.held.command || self.held.ctrl, text)
            && !t.chars().any(char::is_control)
        {
            self.input.push(Event::Text(t.into()));
        }
    }
    /// In points from the upper left corner.
    pub fn moved(&mut self, to: [f64; 2]) {
        self.pointer = pos2(to[0] as f32, to[1] as f32);
        if self.is_open() {
            self.by_keys = false;
            self.input.push(Event::PointerMoved(self.pointer));
        }
    }
    /// The first button. True if the engine isn't to hear it.
    pub fn button(&mut self, s: &mut Scene, is_down: bool) -> bool {
        if self.mode == Mode::Touring && is_down {
            self.end_tour(s);
            self.asks.push(Ask::Capture(true));
            return true;
        }
        self.is_touched = true;
        if !self.is_open() && self.talk.is_open() && is_down {
            if !self.talk.hurry(Instant::now()) && !self.talk.asks() {
                s.engine.key("KeyE", true);
                s.engine.key("KeyE", false);
            }
            return true;
        }
        if self.is_open() {
            self.by_keys = false;
            self.input.push(Event::PointerButton {
                pos: self.pointer,
                button: egui::PointerButton::Primary,
                pressed: is_down,
                modifiers: self.held,
            });
        }
        self.is_open()
    }
    /// In points, above 0 for up. True if the engine isn't to hear it.
    pub fn wheel(&mut self, by: [f64; 2]) -> bool {
        if self.is_open() {
            self.input.push(Event::MouseWheel {
                unit: egui::MouseWheelUnit::Point,
                delta: vec2(by[0] as f32, by[1] as f32),
                phase: egui::TouchPhase::Move,
                source: egui::MouseWheelSource::Unknown,
                modifiers: self.held,
            });
        }
        self.is_open()
    }
    pub fn pinch(&mut self, by: f64) {
        self.input.push(Event::Zoom((1.0 + by as f32).max(0.1)));
    }

    // What happens.

    /// The window has lost the keyboard, or somebody wants the menu.
    pub fn pause(&mut self, s: &mut Scene) {
        if self.mode != Mode::Flying || self.trouble.is_some() {
            return;
        }
        s.engine.let_go();
        self.asks.push(Ask::Capture(false));
        let cell = me(s.engine).map_or([0, 0], |m| m.cell);
        self.menu.fill(self.lands.row(cell, CARDS));
        self.menu.chosen = self.lands.at(cell).map(String::from);
        self.menu.open();
        self.art.go_live(true, Instant::now());
        self.set_mode(Mode::Paused);
    }
    fn set_mode(&mut self, m: Mode) {
        self.mode = m;
        self.next = Instant::now();
        self.next_hud = self.next;
        self.input.clear();
        self.arrows.clear();
        self.is_escape = false;
    }
    fn fly(&mut self) {
        self.at_start = false;
        self.asks.push(Ask::Capture(true));
        self.set_mode(Mode::Flying);
    }
    fn open_map(&mut self, s: &mut Scene) {
        let (Some(m), true) = (me(s.engine), !self.menu.row.is_empty()) else {
            return;
        };
        s.engine.let_go();
        self.asks.push(Ask::Capture(false));
        self.big.open(&m);
        self.set_mode(Mode::Map);
    }
    /// PLAY, or Resume.
    fn play(&mut self, s: &mut Scene) {
        if self.mode == Mode::Paused {
            return self.fly();
        }
        if !self.is_ready {
            self.waits = Some(Waits::Play);
            return;
        }
        let is_there = self.arrival.is_none() && self.art.live.0;
        match self.menu.chosen.clone() {
            Some(kind) if !is_there => {
                let pose = self.lands.spot(&kind, [0, 0]);
                self.arrive(&kind, pose, Then::Fly, None);
            }
            _ => {
                if std::mem::take(&mut self.drifts) {
                    s.engine.stop(); // the camera stays where it is
                }
                self.arrival = None;
                self.fly();
            }
        }
    }
    /// Shows a kind of zone behind the title.
    fn show(&mut self, s: &mut Scene, kind: &str) {
        let now = Instant::now();
        self.art.still(kind, now);
        if !self.is_ready {
            return;
        }
        let pose = self.lands.spot(kind, [0, 0]);
        // Nothing to wait for: the engine drew this view before it let anybody fly.
        if self.at_start && kind == lands::home() {
            self.drift(s, &pose);
            self.art.go_live(true, now);
        } else {
            self.arrive(kind, pose, Then::Title, None);
        }
    }
    fn drift(&mut self, s: &Scene, pose: &Pose) {
        let f = lands::drift(pose);
        self.asked += 1;
        s.engine.play(self.asked, &f.poses, f.laps, f.seconds);
        self.drifts = true;
    }
    /// Puts the camera somewhere, behind a still picture until all is there.
    fn arrive(&mut self, kind: &str, pose: Pose, then: Then, after: Option<&'static str>) {
        let now = Instant::now();
        self.art.still(kind, now);
        self.art.go_live(false, now);
        self.at_start = false;
        self.arrival = Some(Arrival {
            pose: Some(pose),
            then,
            after,
            step: Step::Cover,
            since: now,
            id: 0,
            lacks: false,
        });
        if then != Then::Title {
            self.set_mode(Mode::Arriving);
        }
    }
    fn fly_by_itself(&mut self, s: &mut Scene) {
        if !self.is_ready {
            self.waits = Some(Waits::Tour);
            return;
        }
        let Some(f) = lands::tour(&self.lands, &self.lands.row([0, 0], CARDS)) else {
            return;
        };
        s.engine.let_go();
        self.asks.push(Ask::Capture(false));
        let mut from = f.poses[0];
        from[0] = 0.0;
        let kind = self.lands.at([from[1] as i32, from[2] as i32]);
        let kind = kind.unwrap_or(lands::home()).to_string();
        self.flight = Some(f);
        self.arrive(&kind, from, Then::Tour, None);
    }
    fn end_tour(&mut self, s: &Scene) {
        s.engine.stop();
        self.set_mode(Mode::Flying);
    }

    /// It can't go on, and says why.
    pub fn fail(&mut self, why: &str, report: String) {
        self.trouble = Some(Trouble::new(why.into(), report));
        self.asks.push(Ask::Capture(false));
        self.next = Instant::now();
    }
    /// What went wrong is over, by itself.
    pub fn recover(&mut self) {
        self.trouble = None;
        self.next = Instant::now();
        if !self.is_open() {
            self.asks.push(Ask::Capture(true));
        }
    }
    pub fn has_failed(&self) -> bool {
        self.trouble.is_some()
    }
    /// There is a new engine, which starts where one was.
    pub fn restarted(&mut self, saved: &Saved) {
        let now = Instant::now();
        self.trouble = None;
        (self.is_ready, self.drifts, self.share) = (false, false, 0.0);
        (self.is_whole, self.came) = (false, (0.0, now));
        self.arrival = None;
        let at = saved.at.map(|a| [a[0] as i32, a[1] as i32]);
        let kind = at.and_then(|c| self.lands.at(c)).unwrap_or(lands::home());
        self.art.still(kind, now);
        self.art.live = (false, now.checked_sub(SWAP).unwrap_or(now));
        if self.mode == Mode::Title {
            return;
        }
        self.arrival = Some(Arrival {
            pose: None,
            then: Then::Fly,
            after: None,
            step: Step::Come,
            since: now,
            id: 0,
            lacks: false,
        });
        self.set_mode(Mode::Arriving);
        self.say(
            "The graphics card was away. The world comes back.",
            now + START_MOST,
        );
    }

    /// What stands at the top now.
    fn line(&self) -> Option<String> {
        let note = self.note.as_ref().map(|n| n.0.clone());
        note.or(self.lacks.clone())
    }
    fn say(&mut self, text: &str, until: Instant) {
        self.note = Some((text.into(), until));
        self.next = Instant::now();
    }

    /// Once in each round of the window's loop.
    pub fn go_on(&mut self, s: &mut Scene, is_seen: bool) -> Vec<Ask> {
        let now = Instant::now();
        if !is_seen {
            self.came.1 = now; // nobody draws, so nothing has to come
        }
        self.follow(s, now);
        if self.note.as_ref().is_some_and(|n| n.1 <= now) {
            self.note = None;
            self.next = now;
        }
        if self.is_open() {
            self.hud.hide(s.canvas);
            self.hud_was = None;
            let is_due = self.next <= now || !self.input.is_empty() || self.is_escape;
            if is_seen
                && (is_due || !self.arrows.is_empty() || self.over.ctx.has_requested_repaint())
            {
                self.draw(s, now);
            }
        } else {
            self.over.hide(s.canvas);
            self.cursor = egui::CursorIcon::Default;
            self.input.clear();
            if is_seen && self.next_hud <= now {
                self.next_hud = now + HUD;
                self.draw_hud(s, now);
            }
        }
        std::mem::take(&mut self.asks)
    }
    /// When `go_on` has something to do again, if nothing comes in.
    pub fn until(&self) -> Instant {
        if self.is_open() {
            self.next
        } else {
            self.next_hud
        }
    }

    fn follow(&mut self, s: &mut Scene, now: Instant) {
        if self.trouble.is_some() {
            return;
        }
        let lacks = lacks(&s.heard.lacks);
        if lacks != self.lacks {
            (self.lacks, self.next) = (lacks, now);
        }
        let is_whole = WHOLE.contains(&s.engine.now(Now::State));
        let no_hero = s.engine.hero() == "failed";
        if (is_whole, no_hero) != (self.is_whole, self.no_hero) {
            (self.is_whole, self.no_hero, self.next) = (is_whole, no_hero, now);
        }
        if !self.is_ready {
            let come = [Now::Ready, Now::Written, Now::SeatsFilled].map(|n| s.engine.now(n));
            let come = come.iter().sum();
            if come != self.came.0 {
                self.came = (come, now);
            } else if now - self.came.1 > SILENT {
                let why = silent();
                let report = self.report(&why, s);
                return self.fail(&why, report);
            }
            let n = |n| s.engine.now(n);
            let left = n(Now::Queued) + n(Now::Compiling) + n(Now::Warming);
            let done = n(Now::Ready);
            let share = if done > 0.0 {
                done / (done + left)
            } else {
                0.0
            };
            // It never goes back, and is full only when one can fly.
            let share = self.share.max(share.min(0.97) as f32);
            if share > self.share {
                (self.share, self.next) = (share, now);
            }
            if s.is(Now::CanFly) && n(Now::Frames) > 0.0 {
                self.is_ready = true;
                self.next = now;
                self.ready(s, now);
            }
        }
        self.come(s, now);
        if self.mode == Mode::Touring && s.heard.is_done(self.tour) {
            self.set_mode(Mode::Flying);
            self.asks.push(Ask::Capture(true));
        }
        if self.why_at.is_some_and(|at| at <= now) {
            self.why_at = None;
            if let Some(why) = s.engine.why() {
                self.say(why, now + WHY_STAYS);
            }
        }
        if s.engine.is_at_end() && !std::mem::replace(&mut self.at_end, true) {
            self.say("The world ends here.", now + WHY_STAYS);
        }
        if let Some((was, since)) = self.was {
            let is = s.way();
            if is != was {
                let text = match (was, is) {
                    (_, WALKING) => "walking",
                    (WALKING, _) => "flying",
                    (_, NOCLIP) => "noclip on",
                    _ => "noclip off",
                };
                self.say(text, now + NOTE);
            }
            if is != was || now - since > WAY_MOST {
                self.was = None;
            }
        }
    }
    /// One can fly now.
    fn ready(&mut self, s: &mut Scene, now: Instant) {
        if self.mode != Mode::Title {
            return;
        }
        match self.waits.take() {
            Some(Waits::Tour) => return self.fly_by_itself(s),
            Some(Waits::Play) if self.menu.chosen.is_none() || self.at_home() => {
                self.art.go_live(true, now);
                return self.fly();
            }
            Some(Waits::Play) => return self.play(s),
            None => {}
        }
        match self.menu.chosen.clone() {
            Some(kind) => self.show(s, &kind),
            None => self.art.go_live(true, now),
        }
    }
    fn at_home(&self) -> bool {
        self.at_start && self.menu.chosen.as_deref() == Some(lands::home())
    }

    /// The next step on the way to a place.
    fn come(&mut self, s: &mut Scene, now: Instant) {
        let covers = |a: &Arrival| a.step == Step::Come && a.pose.is_some();
        s.engine.unseen(self.arrival.as_ref().is_some_and(covers));
        let Some(mut a) = self.arrival.take() else {
            return;
        };
        let since = now - a.since;
        match a.step {
            Step::Cover if since >= SWAP => {
                if let Some(pose) = &a.pose {
                    self.drifts = false;
                    s.engine.stop();
                    s.engine.unseen(true);
                    self.asked += 1;
                    a.id = self.asked;
                    s.engine.go(a.id, pose);
                }
                (a.step, a.since) = (Step::Come, now);
            }
            Step::Come => {
                let can = s.is(Now::CanFly);
                let is_there = match a.pose {
                    Some(_) => s.heard.is_done(a.id),
                    None => can && s.engine.now(Now::Frames) > 0.0,
                };
                // The engine takes a moment to see that the ground there is missing.
                a.lacks |= !can;
                let most = match a.pose {
                    None => START_MOST,
                    Some(_) if !can => GROUND_MOST,
                    Some(_) => COVER_MOST,
                };
                if is_there || since >= most {
                    self.note = None;
                    self.art.go_live(true, now);
                    if let (Then::Title, Some(p)) = (a.then, &a.pose) {
                        self.drift(s, p);
                        self.next = now;
                        return;
                    }
                    if let (Then::Tour, Some(f)) = (a.then, self.flight.take()) {
                        self.asked += 1;
                        self.tour = self.asked;
                        s.engine.play(self.tour, &f.poses, f.laps, f.seconds);
                    }
                    (a.step, a.since) = (Step::Uncover, now);
                } else if a.lacks && since >= GROUND_NOTE && self.note.is_none() {
                    self.say("The ground here is still arriving.", now + GROUND_MOST);
                }
            }
            Step::Uncover if since >= SWAP => {
                if a.then == Then::Tour {
                    return self.set_mode(Mode::Touring);
                }
                self.fly();
                // A camera that is put somewhere flies through everything.
                if let (Some(key), NOCLIP) = (a.after, s.way()) {
                    s.engine.key(key, true);
                    s.engine.key(key, false);
                }
                return;
            }
            _ => {}
        }
        self.next = self.next.min(now);
        self.arrival = Some(a);
    }

    fn input(&mut self, now: Instant) -> RawInput {
        RawInput {
            time: Some((now - self.began).as_secs_f64()),
            events: std::mem::take(&mut self.input),
            ..Default::default()
        }
    }

    /// The menu, the map or the still picture.
    fn draw(&mut self, s: &mut Scene, now: Instant) {
        let input = self.input(now);
        let me = me(s.engine);
        let here = me.and_then(|m| self.lands.at(m.cell)).map(String::from);
        let at_start = match s.saved.at {
            Some(at) if !self.is_ready => self.lands.at([at[0] as i32, at[1] as i32]),
            _ => None,
        };
        let here = here.or(at_start.map(String::from));
        let arrows = std::mem::take(&mut self.arrows);
        let facts = Facts {
            is_paused: self.mode == Mode::Paused,
            is_ready: self.is_ready,
            is_whole: self.is_whole,
            no_hero: self.no_hero,
            share: self.share,
            waits: self.waits.is_some(),
            here: here.as_deref(),
            arrows: &arrows,
            is_escape: std::mem::take(&mut self.is_escape),
            by_keys: self.by_keys,
            is_full: s.is_full,
            can_tour: !self.menu.row.is_empty(),
        };
        let cover = self.art.cover(now);
        let turned = part(self.art.since, now);
        let (mode, note) = (self.mode, self.line());
        let (mut act, mut wish) = (None, None);
        let was = s.saved.clone();
        let mut saved = was.clone();
        let Front {
            over,
            art,
            menu,
            big,
            lands,
            trouble,
            ..
        } = self;
        let mut is_whole = true;
        let (again, copied, cursor) = over.draw(input, s, |ui, pics| {
            let screen = ui.max_rect();
            let p = ui.painter().clone();
            if mode == Mode::Map && trouble.is_none() {
                if let Some(m) = &me {
                    wish = big.show(ui, lands, m, pics);
                }
                return;
            }
            if cover > 0.0 && mode != Mode::Paused {
                let ground = Color32::from_rgb(0x0d, 0x1a, 0x26);
                p.rect_filled(screen, 0.0, ground.gamma_multiply(cover));
                let both = [(&art.before, 1.0), (&art.now, turned)];
                for (kind, shown) in both {
                    let Some(kind) = kind else { continue };
                    let is_first = art.before.is_none();
                    let there = pics.get(ui.ctx(), &format!("{kind}-wide"), is_first);
                    is_whole &= there.is_some();
                    if let Some(there) = there {
                        let tint = Color32::WHITE.gamma_multiply(cover * shown);
                        look::cover(&p, screen, there, 0.34, tint);
                    }
                }
            }
            if let Some(t) = trouble {
                act = t.show(ui);
                return;
            }
            if matches!(mode, Mode::Title | Mode::Paused) {
                menu::shade(&p, screen);
                act = menu.show(ui, &facts, &mut saved, lands, pics);
            }
            if let Some(n) = &note {
                say_above(&p, screen, n);
            }
        });
        self.cursor = cursor;
        let is_moving = (cover > 0.0 && cover < 1.0) || turned < 1.0;
        let again = if is_moving { Duration::ZERO } else { again };
        // A picture that isn't unpacked yet asks for itself when it is.
        self.next = now
            + again.min(if is_whole {
                Duration::from_secs(3600)
            } else {
                SWAP / 10
            });
        self.asks.extend(copied.map(Ask::Copy));
        if saved != was {
            *s.saved = saved;
        }
        self.answer(s, act, wish);
    }

    fn answer(&mut self, s: &mut Scene, act: Option<Act>, wish: Option<Wish>) {
        if act.is_some() || wish.is_some() {
            self.next = Instant::now();
        }
        match act {
            Some(Act::Play) => self.play(s),
            Some(Act::Choose(kind)) => {
                let is_other = self.menu.chosen.as_ref() != Some(&kind);
                self.menu.chosen = Some(kind.clone());
                if is_other {
                    self.show(s, &kind);
                }
            }
            Some(Act::Travel(kind)) => {
                let from = me(s.engine).map_or([0, 0], |m| m.cell);
                let pose = self.lands.spot(&kind, from);
                self.arrive(&kind, pose, Then::Fly, None);
            }
            Some(Act::Tour) => self.fly_by_itself(s),
            Some(Act::CallMe(name)) => {
                // The engine keeps what can be read. What it doesn't take is as it was before.
                if let Some(name) = s.engine.call_me(&name) {
                    s.saved.name = name;
                }
            }
            Some(Act::Full(on)) => self.asks.push(Ask::Full(on)),
            Some(Act::Restart) => self.asks.push(Ask::Restart),
            Some(Act::Copy(t)) => self.asks.push(Ask::Copy(t)),
            Some(Act::Quit) => self.asks.push(Ask::Quit),
            None => {}
        }
        match wish {
            Some(Wish::Close) => self.fly(),
            Some(Wish::Go(place)) => {
                let (way, rides) = (s.way(), s.is(Now::Rides));
                let heading = s.engine.now(Now::Heading);
                let pose = self.lands.pose_for(&place, heading, way == WALKING);
                let after = match way {
                    NOCLIP => None,
                    _ if rides => Some("KeyB"),
                    WALKING => Some("KeyF"),
                    _ => Some("KeyN"),
                };
                self.arrive(&place.kind, pose, Then::Fly, after);
            }
            None => {}
        }
    }

    /// The small map, the numbers, and a line now and then.
    fn draw_hud(&mut self, s: &mut Scene, now: Instant) {
        if s.saved.numbers && now - self.numbers.1 >= NUMBERS {
            self.numbers = (numbers(s, &self.lands), now);
        }
        let me = me(s.engine);
        self.talk.follow(&s.heard.talk_look, &s.heard.talk, now);
        let text = if s.saved.numbers {
            self.numbers.0.clone()
        } else {
            String::new()
        };
        let hint = s.engine.hint();
        let note = self.line();
        let place = me.unwrap_or_default();
        // To the centimetre, and to a thousandth of a turn's part.
        let at = [
            place.at[0] * 100.0,
            place.at[1] * 100.0,
            place.heading * 1000.0,
        ];
        let key: HudKey = (
            at.map(|v| v as i64),
            place.people,
            place.on_foot,
            text,
            note,
            hint,
            s.size,
            self.talk.shown(now).map(|n| (n, s.heard.talk.clone())),
        );
        let is_new = self.hud_was.as_ref() != Some(&key);
        if !is_new && !self.hud.ctx.has_requested_repaint() {
            return;
        }
        let input = RawInput {
            time: Some((now - self.began).as_secs_f64()),
            ..Default::default()
        };
        let Front {
            hud,
            small,
            lands,
            talk,
            ..
        } = self;
        let _ = hud.draw(input, s, |ui, pics| {
            let screen = ui.max_rect();
            let p = ui.painter().clone();
            if let Some(m) = &me
                && !lands.names.is_empty()
            {
                small.show(&p, screen, lands, m, pics);
            }
            if !key.3.is_empty() {
                let g = look::laid(&p, &key.3, PLAIN, Color32::WHITE, f32::INFINITY);
                let r =
                    Rect::from_min_size(screen.min + vec2(8.0, 8.0), g.size() + vec2(20.0, 16.0));
                p.rect_filled(r, 4.0, glass(0, 0, 0, 0.667));
                p.galley(r.min + vec2(10.0, 8.0), g, Color32::WHITE);
            }
            if let Some(n) = &key.4 {
                say_above(&p, screen, n);
            }
            if let Some(h) = key.5 {
                let t = Type(Face::Mono, 15.0, 0.0);
                let g = look::laid(&p, h, t, Color32::WHITE, screen.width() - 60.0);
                let at = pos2(screen.center().x, screen.bottom() - screen.height() * 0.12);
                let r = Align2::CENTER_BOTTOM.anchor_size(at, g.size() + vec2(28.0, 18.0));
                p.rect_filled(r, 6.0, glass(0, 0, 0, 0.8));
                p.galley(r.min + vec2(14.0, 9.0), g, Color32::WHITE);
            }
            talk.draw(&p, screen, now);
        });
        self.hud_was = Some(key);
    }

    /// Everything that helps to find out what went wrong, as text.
    pub fn report(&self, why: &str, s: &Scene) -> String {
        let n = |n| s.engine.now(n);
        let at = s
            .engine
            .pose()
            .map_or("nowhere yet".into(), |p| format!("{p:.1?}"));
        let doing = format!("{:?}", self.mode).to_lowercase();
        let [w, h] = s.size;
        let log: Vec<&str> = s.heard.log.iter().rev().map(|l| &l[..]).collect();
        format!(
            "error    {why}\napp      {}\nwindow   {w} x {h} at {}\n\
             doing    {doing}, for {:.0} s\nat       {at}\nlost     the graphics card {:.0} times\n\
             shaders  {:.0} ready, {:.0} failed\nerrors   {:.0} of the graphics card\n{}\nlatest first:\n{}",
            crate::window::build(),
            s.scale,
            self.began.elapsed().as_secs_f64(),
            n(Now::DeviceLosses),
            n(Now::Ready),
            n(Now::Failed),
            n(Now::GpuErrors),
            s.heard.machine.trim(),
            log.join("\n"),
        )
    }
}

/// Where the player is, once there is a picture.
fn me(e: &Engine) -> Option<Me> {
    let p = e.place()?;
    let is = |n| e.now(n) == 1.0;
    let cell: Cell = p.world.map(|v| (v / CELL).round() as i32);
    Some(Me {
        cell,
        at: p.world,
        heading: e.now(Now::Heading),
        on_foot: e.now(Now::Way) as u32 == WALKING || is(Now::Rides),
        people: e.now(Now::Others) as i32 + 1,
    })
}

/// What a player reads if files of the world are missing or damaged. The rest of it is there. The page says the same
/// in `web/loading.js`, and there it helps to load it again.
fn lacks(files: &[String]) -> Option<String> {
    let mut names = Vec::new();
    for f in files {
        let name = lands::name_of(f.split('.').next().unwrap_or(f));
        if !names.contains(&name) {
            names.push(name);
        }
    }
    let last = names.pop()?;
    let all = match names.len() {
        0 => last,
        _ => format!("{} and {last}", names.join(", ")),
    };
    Some(format!(
        "A part of the world can't be read: {all}. Everything else goes on. The app isn't whole: get it anew."
    ))
}

/// One line at the top of the picture.
fn say_above(p: &egui::Painter, screen: Rect, text: &str) {
    let g = look::laid(p, text, PLAIN, TEXT, screen.width() - 60.0);
    let at = pos2(screen.center().x, screen.top() + 14.0);
    let r = Align2::CENTER_TOP.anchor_size(at, g.size() + vec2(32.0, 14.0));
    p.rect_filled(r, 0.0, glass(6, 10, 18, 0.8));
    p.galley(r.min + vec2(16.0, 7.0), g, TEXT);
}

/// egui's name of a key.
fn key_of(code: &str) -> Option<Key> {
    let bare = code.strip_prefix("Key").or(code.strip_prefix("Digit"));
    Key::from_name(match code {
        "Equal" => "Equals",
        "NumpadAdd" => "Plus",
        "NumpadSubtract" => "Minus",
        "NumpadEnter" => "Enter",
        _ => bare.unwrap_or(code),
    })
}

/// The numbers in the corner, laid out as in `page.rs`.
fn numbers(s: &Scene, lands: &Lands) -> String {
    let now = |n| s.engine.now(n);
    let state = match now(Now::State) as u32 {
        0 => "loading",
        1 => "running",
        2 => "done",
        3 => "failed",
        _ => "restarting",
    };
    let rows = s.engine.frames(600);
    let recent = &rows[rows.len().saturating_sub(121)..];
    let gap = |w: &[report::FrameRow]| w[1][frame::RAF] - w[0][frame::RAF];
    let gaps = report::spread(recent.windows(2).map(gap));
    let worst = report::spread(rows.windows(2).map(gap)).max;
    let cpu = report::spread(recent.iter().map(|r| r[frame::CPU]));
    let column = |c: usize| recent.iter().map(move |r| r[c]);
    let gpu = match report::spread(column(frame::GPU).filter(|v| *v >= 0.0)) {
        s if s.n > 0 => format!("{:6.2} ms   p99 {:5.2}", s.p50, s.p99),
        _ => "not timed".into(),
    };
    let triangles = report::spread(column(frame::TRIANGLES).filter(|v| *v > 0.0));
    let triangles = if triangles.n > 0 { triangles.p50 } else { 0.0 };
    let mb = |n| now(n) / 1_048_576.0;
    let cell = [Now::CellX, Now::CellZ].map(|n| now(n) as i32);
    let zone = lands.at(cell).map_or("no zone".into(), lands::name_of);
    format!(
        "{state}   {:.0} x {:.0}\n\
         fps     {:6.1}   worst {worst:5.1} ms in 5 s\n\
         gpu     {gpu}\n\
         cpu     {:6.2} ms   p99 {:5.2}\n\
         drawn   {:6.2} M triangles\n\
         detail  land {:.0}%   copies {:.0}%   picture {:.0}%\n\
         shaders {:6.0} ready  {:.0} compiling  {:.0} warming  {:.0} waiting\n\
         \x20       {:6.0} done  {:.0} late  {:.0} failed  {:.0} dropped\n\
         memory  {:6.0} MB pools  {:.0} screen\n\
         camera  {:.0} m up  {:.0} m/s\n\
         zone    {zone} {} {}\n\
         {}",
        now(Now::Width),
        now(Now::Height),
        1000.0 / gaps.mean,
        cpu.p50,
        cpu.p99,
        triangles / 1e6,
        now(Now::Quality) * 100.0,
        now(Now::CopyDetail) * 100.0,
        now(Now::Picture) * 100.0,
        now(Now::Ready),
        now(Now::Compiling),
        now(Now::Warming),
        now(Now::Queued),
        now(Now::Jobs),
        now(Now::Late),
        now(Now::Failed),
        now(Now::Evicted),
        mb(Now::PoolBytes),
        mb(Now::TargetBytes),
        now(Now::HeightAbove),
        now(Now::Speed),
        cell[0],
        cell[1],
        report::moves(now),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keys_have_eguis_names() {
        for (code, key) in [
            ("KeyM", Key::M),
            ("ArrowLeft", Key::ArrowLeft),
            ("Equal", Key::Equals),
            ("Minus", Key::Minus),
            ("Enter", Key::Enter),
            ("Escape", Key::Escape),
            ("Digit3", Key::Num3),
            ("Backspace", Key::Backspace),
        ] {
            assert_eq!(key_of(code), Some(key), "{code}");
        }
        assert_eq!(key_of("Unidentified"), None);
    }

    #[test]
    fn a_file_that_is_missing_is_named() {
        let mut heard = Heard::default();
        // As the loaders write them into the console: nothing else tells the app of a file that isn't there.
        let mut hear = |t: &str| {
            stand::console::warn_1(&t.into());
            heard.listen();
            lacks(&heard.lacks)
        };
        assert_eq!(hear("something else: is odd"), None);
        let one = hear("./data/village.wshard: status 404").unwrap();
        assert!(one.contains("read: Village. Every"), "{one}");
        // The page has the same words.
        let page = include_str!("../../../web/loading.js");
        for words in [
            "A part of the world can't be read: ",
            ". Everything else goes on. ",
        ] {
            assert!(one.contains(words) && page.contains(words), "{words}");
        }
        assert_eq!(hear("./data/village.wshard: status 404"), Some(one));
        let one = hear("the tables of ./data/village.wshard: there are none");
        assert!(one.unwrap().contains("read: Village. Every"));
        let two = hear("no hero: ./data/spirit.wshero: status 404").unwrap();
        assert!(two.contains("read: Village and Spirit. Every"), "{two}");
        // As `fetcher.rs` writes them into the console.
        for said in [
            "./data/nalati.wshard: piece 1550 stays broken",
            "./data/nalati.wshard can't be had, or is another file on the server now: status 416",
        ] {
            stand::console::error_1(&said.into());
        }
        heard.listen();
        assert_eq!(heard.lacks.last().unwrap(), "nalati.wshard");
        assert_eq!(heard.lacks.len(), 3);
    }

    #[test]
    fn a_still_picture_goes_and_comes() {
        let now = Instant::now();
        let mut a = Art {
            now: None,
            before: None,
            since: now,
            live: (false, now),
        };
        let later = now + SWAP;
        assert_eq!(a.cover(later), 1.0);
        a.still("nalati", later);
        a.still("nalati", later + SWAP);
        assert_eq!((a.before.clone(), a.since), (None, later));
        a.go_live(true, later);
        assert_eq!(a.cover(later), 1.0);
        assert_eq!(a.cover(later + SWAP), 0.0);
    }
}
