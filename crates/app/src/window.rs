//! The window: its keys and its mouse go to the engine, and the engine draws into it.

use std::cell::RefCell;
use std::io::Write;
use std::process::{Command, Stdio};
use std::rc::Rc;
use std::sync::Arc;
use std::time::{Duration, Instant};

use client::native::Engine;
use client::report::Now;
use stand::Canvas;
use winit::application::ApplicationHandler;
use winit::dpi::{LogicalPosition, LogicalSize};
use winit::event::{
    DeviceEvent, DeviceId, ElementState, MouseButton, MouseScrollDelta, WindowEvent,
};
use winit::event_loop::{ActiveEventLoop, ControlFlow, EventLoop};
use winit::keyboard::{KeyCode, ModifiersState, PhysicalKey};
use winit::platform::macos::{ActivationPolicy, EventLoopBuilderExtMacOS};
use winit::window::{CursorGrabMode, CursorIcon, Fullscreen, Window, WindowId, WindowLevel};

use crate::Asked;
use crate::music::Music;
use crate::play::{Heard, Player, lands, leave};
use crate::saved::{Frame, Saved, Shelf};
use crate::screen::{Beating, Screen};
use crate::ui::{Ask, Front, Scene};

/// `Now::State`: the card was lost, and comes back.
const RESTARTING: f64 = 4.0;
const TITLE: &str = "Wildshard";
/// Between two pictures if the screen doesn't say how many it shows.
const PERIOD: Duration = Duration::from_nanos(1_000_000_000 / 60);
/// So often it is looked whether the picture has to be dark. A wind goes 1.5 m in that time.
const LOOK: Duration = Duration::from_millis(50);
/// So often a test's steps go on.
const TICK: Duration = Duration::from_millis(2);
/// A smaller window has no room for the menu.
const LEAST: LogicalSize<f64> = LogicalSize::new(900.0, 560.0);
/// More losses of the card than this in such a time, and it isn't tried again by itself.
const MANY: usize = 3;
const MANY_IN: Duration = Duration::from_secs(60);
/// A card that isn't open again after so long won't be. Only a new engine helps then.
const REOPENS: Duration = Duration::from_secs(30);
/// The same as `MANY_IN` for these, which take their time.
const MANY_SLOW_IN: Duration = Duration::from_secs(600);

/// If the drawing thread hasn't begun a picture for so long, it hangs: usually in a call to the card.
const HANGS: Duration = Duration::from_secs(20);
/// What is said then.
pub const STILL: &str = "The drawing thread doesn't answer any more.";

/// Whether the drawing thread goes on.
struct Pulse {
    beat: f64,
    since: Instant,
}
impl Pulse {
    /// `has_to`: it is seen, and isn't waiting for a new card. Before its first picture it may take its time.
    fn stands(&mut self, now: Instant, beat: f64, has_to: bool) -> bool {
        if beat != self.beat || beat == 0.0 || !has_to {
            *self = Pulse { beat, since: now };
        }
        now - self.since > HANGS
    }
}

/// Something came for the window's thread.
struct Ring;

struct Open {
    window: Arc<Window>,
    canvas: Arc<Canvas>,
    engine: Engine,
    screen: Screen,
    /// None where the screen gives none: then the pictures come by our own clock.
    _beats: Option<Beating>,
    /// Has the mouse to itself.
    captured: bool,
    cursor: CursorIcon,
    dragging: bool,
    held: ModifiersState,
    /// None in tests that didn't ask for it.
    front: Option<Front>,
}

struct App {
    asked: Asked,
    saved: Saved,
    shelf: Shelf,
    open: Option<Open>,
    heard: Rc<RefCell<Heard>>,
    player: Option<Player>,
    /// Not in tests.
    music: Option<Music>,
    /// The window is somewhere where one can see it.
    is_seen: bool,
    /// When the card was lost and a new engine began.
    lost: Vec<Instant>,
    /// Since when the engine waits for a new card.
    reopens: Option<Instant>,
    pulse: Pulse,
    /// The drawing thread hangs. It can't be ended, and holds what a new one would need.
    hangs: bool,
    /// Another process goes on after this one.
    goes_on: bool,
    /// Parts of a point that the mouse has moved and nobody was told.
    rest: [f64; 2],
    end: Result<(), String>,
}

pub fn open(asked: Asked) -> Result<(), String> {
    let mut builder = EventLoop::<Ring>::with_user_event();
    if asked.hidden || asked.ghost {
        // Neither in the Dock nor in front of anything.
        builder
            .with_activation_policy(ActivationPolicy::Prohibited)
            .with_activate_ignoring_other_apps(false);
    }
    let events = builder.build().map_err(|e| e.to_string())?;
    let proxy = events.create_proxy();
    stand::ring_with(move || drop(proxy.send_event(Ring)));
    let player = asked.play.as_deref().map(Player::new);
    // Whoever tests wants no sound.
    let is_play = player.is_none() && !asked.hidden && !asked.ghost;
    let (shelf, mut saved) = Shelf::open(asked.saved.clone());
    saved.music = asked.volume.unwrap_or(saved.music);
    let music = is_play.then(|| Music::new(&asked.data, saved.music));
    let mut app = App {
        asked,
        saved,
        shelf,
        open: None,
        heard: Rc::default(),
        player,
        music,
        is_seen: true,
        lost: Vec::new(),
        reopens: None,
        pulse: Pulse {
            beat: 0.0,
            since: Instant::now(),
        },
        hangs: false,
        goes_on: false,
        rest: [0.0; 2],
        end: Ok(()),
    };
    events.run_app(&mut app).map_err(|e| e.to_string())?;
    app.end
}

impl App {
    fn start(&mut self, events: &ActiveEventLoop) -> Result<Open, String> {
        let [w, h] = self.asked.size;
        let is_seen = !self.asked.hidden && !self.asked.ghost;
        let mut how = Window::default_attributes()
            .with_title(TITLE)
            .with_inner_size(LogicalSize::new(w, h))
            .with_min_inner_size(LEAST)
            .with_visible(is_seen)
            .with_active(is_seen);
        let screens: Vec<_> = events
            .available_monitors()
            .map(|m| {
                let (at, size) = (m.position(), m.size());
                let at: LogicalPosition<f64> = at.to_logical(m.scale_factor());
                let size: LogicalSize<f64> = size.to_logical(m.scale_factor());
                [at.into(), size.into()]
            })
            .collect();
        if let Some(f) = self.saved.window.filter(|f| f.can_be_seen(&screens)) {
            how = how
                .with_position(LogicalPosition::<f64>::from(f.at))
                .with_inner_size(LogicalSize::<f64>::from(f.size));
        }
        if self.saved.is_full && is_seen {
            how = how.with_fullscreen(Some(Fullscreen::Borderless(None)));
        }
        let window = Arc::new(events.create_window(how).map_err(|e| e.to_string())?);
        let screen = Screen::new(&window)?;
        let surface = screen.surface()?;
        let size: [u32; 2] = window.inner_size().into();
        let canvas = Canvas::new(Some(surface), size, period(&window));
        let front = self.asked.menu.then(|| {
            // In a window that nobody sees the menu goes into the picture, so that a test can look at it.
            let glass = screen.glass().inspect_err(|e| eprintln!("app: {e}"));
            Front::new(
                lands(&self.asked),
                &self.saved,
                glass.ok().filter(|_| is_seen),
            )
        });
        let engine = self.engine(&canvas, size, window.scale_factor())?;
        if self.asked.ghost {
            window.set_window_level(WindowLevel::AlwaysOnTop);
            screen.haunt();
        }
        let beats = screen.beats_for(&canvas);
        Ok(Open {
            window,
            canvas,
            engine,
            screen,
            _beats: beats.inspect_err(|e| eprintln!("app: {e}")).ok(),
            captured: false,
            cursor: CursorIcon::Default,
            dragging: false,
            held: ModifiersState::default(),
            front,
        })
    }
    /// A new one, which begins where one was.
    fn engine(
        &mut self,
        canvas: &Arc<Canvas>,
        size: [u32; 2],
        scale: f64,
    ) -> Result<Engine, String> {
        self.heard = Rc::default();
        let heard = self.heard.clone();
        let hear = move |s| heard.borrow_mut().hear(s);
        let query = self.asked.query.clone() + &self.saved.options();
        let engine = Engine::start(canvas, size, &query, &self.saved.before(), hear)?;
        engine.resize(size, scale);
        if self.asked.saved.is_some() || self.asked.menu {
            self.saved.tell(&engine);
        }
        Ok(engine)
    }
    /// The engine can't go on: another one takes its place.
    fn renew(&mut self) -> Result<(), String> {
        self.look();
        let Some(mut open) = self.open.take() else {
            return Ok(());
        };
        open.engine.end();
        // What has just been told about the card counts already.
        self.saved.heed(&mut self.heard.borrow_mut(), &open.engine);
        self.saved.starting = None;
        let (size, scale) = (open.window.inner_size().into(), open.window.scale_factor());
        // A test's own losses of the card were for the engine before this one.
        self.asked.query = without_losses(&self.asked.query);
        let new = self.engine(&open.canvas, size, scale);
        if let (Ok(_), Some(f)) = (&new, &mut open.front) {
            f.restarted(&self.saved);
        }
        let done = new.map(|new| open.engine = new);
        self.open = Some(open);
        done
    }
    /// What went wrong, if anything did.
    fn care(&mut self) -> Result<(), String> {
        let (error, again) = {
            let mut heard = self.heard.borrow_mut();
            (heard.error.clone(), heard.again.take())
        };
        let mut why = error;
        let again = match again {
            Some(says) => Some((says, MANY_IN)),
            None => self.waits_too_long().then(|| {
                let says = "it went away and doesn't come back";
                (says.into(), MANY_SLOW_IN)
            }),
        };
        if let (None, Some((says, within))) = (&why, again) {
            let now = Instant::now();
            self.lost.retain(|t| now - *t < MANY_SLOW_IN);
            let times = self.lost.iter().filter(|t| now - **t < within).count();
            if times < MANY {
                self.lost.push(now);
                eprintln!("app: a new engine: {says}");
                return self.renew();
            }
            why = Some(format!(
                "The graphics card was lost {} times: {says}.",
                times + 1
            ));
        }
        let (Some(why), Some(open)) = (why, &mut self.open) else {
            return Ok(());
        };
        let Some(front) = &mut open.front else {
            return Err(why);
        };
        if !front.has_failed() {
            eprintln!("app: {why}");
            let heard = self.heard.borrow();
            let scene = scene(
                &open.window,
                &open.engine,
                &open.canvas,
                &mut self.saved,
                &heard,
            );
            let report = front.report(&why, &scene);
            front.fail(&why, report);
        }
        Ok(())
    }
    /// The engine asked for a new card, and none comes.
    fn waits_too_long(&mut self) -> bool {
        let state = self.open.as_ref().map(|o| o.engine.now(Now::State));
        if !self.is_seen || state != Some(RESTARTING) {
            self.reopens = None;
            return false;
        }
        let now = Instant::now();
        let is_long = now - *self.reopens.get_or_insert(now) > REOPENS;
        if is_long {
            self.reopens = None;
        }
        is_long
    }
    /// Whether pictures still come.
    fn feel(&mut self) {
        let Some(open) = &mut self.open else { return };
        let now = |n| open.engine.now(n);
        let has_to = self.is_seen && now(Now::State) != RESTARTING;
        let hangs = self.pulse.stands(Instant::now(), now(Now::Beat), has_to);
        let was = std::mem::replace(&mut self.hangs, hangs);
        let Some(front) = &mut open.front else { return };
        if was && !hangs {
            front.recover();
        } else if hangs && !was && !front.has_failed() {
            eprintln!("app: {STILL}");
            let heard = self.heard.borrow();
            let (w, e, c) = (&open.window, &open.engine, &open.canvas);
            let report = front.report(STILL, &scene(w, e, c, &mut self.saved, &heard));
            front.fail(STILL, report);
        } else {
            // Something else had gone wrong before.
            self.hangs &= was;
        }
    }
    /// The menu, the map, and what they want.
    fn go_on(&mut self, events: &ActiveEventLoop) -> Option<Instant> {
        let open = self.open.as_mut()?;
        let was = self.saved.clone();
        let asks = {
            let heard = self.heard.borrow();
            let mut s = scene(
                &open.window,
                &open.engine,
                &open.canvas,
                &mut self.saved,
                &heard,
            );
            let front = open.front.as_mut()?;
            front.go_on(&mut s, self.is_seen)
        };
        let s = &self.saved;
        s.tell_new(&was, &open.engine);
        if let (Some(m), true) = (&mut self.music, was.music != s.music) {
            m.set_volume(s.music);
        }
        let mut again = false;
        let is_test = self.asked.hidden || self.asked.ghost;
        for ask in asks {
            match ask {
                // Full screen would show the window, and the clipboard is the player's.
                Ask::Full(_) | Ask::Copy(_) if is_test => println!("asks for {ask:?}"),
                // A test never takes anybody's mouse.
                Ask::Capture(on) => open.capture(on && open.window.has_focus()),
                Ask::Full(on) if on != open.window.fullscreen().is_some() => open.turn_full(),
                Ask::Full(_) => {}
                Ask::Copy(text) => copy(&text),
                Ask::Restart if self.hangs => {
                    self.goes_on = true;
                    events.exit();
                }
                Ask::Restart => again = true,
                Ask::Quit => events.exit(),
            }
        }
        let front = open.front.as_ref()?;
        open.screen.show_glass(front.is_open());
        if !open.captured {
            let icon = cursor(front.cursor);
            if std::mem::replace(&mut open.cursor, icon) != icon {
                open.window.set_cursor(icon);
            }
        }
        let until = front.until();
        if again && let Err(e) = self.renew() {
            self.heard.borrow_mut().error = Some(e);
        }
        Some(until)
    }
    /// What is to be remembered, as it is now.
    fn look(&mut self) {
        let Some(open) = &self.open else { return };
        if open.front.as_ref().is_none_or(Front::is_in_world) {
            self.saved.look(&open.engine);
        }
        let w = &open.window;
        self.saved.is_full = w.fullscreen().is_some();
        // A full screen says nothing about where the window was before.
        if let (false, Ok(at)) = (self.saved.is_full, w.outer_position()) {
            let scale = w.scale_factor();
            let at: LogicalPosition<f64> = at.to_logical(scale);
            let size: LogicalSize<f64> = w.inner_size().to_logical(scale);
            self.saved.window = Some(Frame {
                at: at.into(),
                size: size.into(),
            });
        }
    }
    fn front<T>(&mut self, f: impl FnOnce(&mut Front, &mut Scene) -> T) -> Option<T> {
        let open = self.open.as_mut()?;
        let heard = self.heard.borrow();
        let mut s = scene(
            &open.window,
            &open.engine,
            &open.canvas,
            &mut self.saved,
            &heard,
        );
        Some(f(open.front.as_mut()?, &mut s))
    }
    fn stop(&mut self, events: &ActiveEventLoop, end: Result<(), String>) {
        self.end = end;
        events.exit();
    }
}

/// The options without those that have a test lose the card: `lose`, `lose_at` and `lose_why`.
fn without_losses(query: &str) -> String {
    let all = query.split('&').filter(|o| !o.starts_with("lose"));
    all.collect::<Vec<_>>().join("&")
}

/// How long the window's screen shows a picture.
fn period(window: &Window) -> Duration {
    let screen = window.current_monitor();
    let rate = screen.and_then(|s| s.refresh_rate_millihertz());
    rate.map_or(PERIOD, |r| {
        Duration::from_secs_f64(1000.0 / f64::from(r.max(1)))
    })
}

impl Open {
    fn capture(&mut self, on: bool) {
        // Where the system refuses, dragging still works.
        let held = on && self.window.set_cursor_grab(CursorGrabMode::Locked).is_ok();
        if !held {
            let _ = self.window.set_cursor_grab(CursorGrabMode::None);
        }
        self.window.set_cursor_visible(!held);
        self.captured = held;
    }
    /// The Mac's own key for it, and its green button does the same.
    fn turn_full(&self) {
        let full = self.window.fullscreen().is_none();
        self.window
            .set_fullscreen(full.then_some(Fullscreen::Borderless(None)));
    }
}

fn scene<'a>(
    window: &Window,
    engine: &'a Engine,
    canvas: &'a Canvas,
    saved: &'a mut Saved,
    heard: &'a Heard,
) -> Scene<'a> {
    Scene {
        engine,
        canvas,
        saved,
        heard,
        size: window.inner_size().into(),
        scale: window.scale_factor(),
        is_full: window.fullscreen().is_some(),
    }
}

/// How the mouse looks over the menu.
fn cursor(c: egui::CursorIcon) -> CursorIcon {
    match c {
        egui::CursorIcon::PointingHand => CursorIcon::Pointer,
        egui::CursorIcon::Crosshair => CursorIcon::Crosshair,
        egui::CursorIcon::Grabbing => CursorIcon::Grabbing,
        egui::CursorIcon::Text => CursorIcon::Text,
        _ => CursorIcon::Default,
    }
}

/// The clipboard, by way of the system's own small programs.
fn copy(text: &str) {
    let done = Command::new("/usr/bin/pbcopy")
        .env("LANG", "en_US.UTF-8")
        .stdin(Stdio::piped())
        .spawn()
        .and_then(|mut c| {
            if let Some(mut to) = c.stdin.take() {
                to.write_all(text.as_bytes())?;
            }
            c.wait()
        });
    if let Err(e) = done {
        eprintln!("app: can't copy: {e}");
    }
}
pub fn pasted() -> String {
    let out = Command::new("/usr/bin/pbpaste")
        .env("LANG", "en_US.UTF-8")
        .output();
    out.map_or(String::new(), |o| String::from_utf8_lossy(&o.stdout).into())
}
/// Its version, the commit it was made from, and the page's release that it is like, if `mac/bundle.sh` made it.
pub fn build() -> String {
    let version = option_env!("WILDSHARD_VERSION").unwrap_or(env!("CARGO_PKG_VERSION"));
    let build = option_env!("WILDSHARD_BUILD").unwrap_or("of a test");
    format!("{version}, build {build}")
}

impl ApplicationHandler<Ring> for App {
    fn resumed(&mut self, events: &ActiveEventLoop) {
        if self.open.is_none() {
            match self.start(events) {
                Ok(open) => self.open = Some(open),
                Err(e) => self.stop(events, Err(e)),
            }
        }
    }

    fn user_event(&mut self, _: &ActiveEventLoop, _: Ring) {}

    fn window_event(&mut self, events: &ActiveEventLoop, _: WindowId, event: WindowEvent) {
        let Some(open) = &mut self.open else { return };
        match event {
            // A test's window is never seen, and has to go on all the same.
            WindowEvent::Occluded(is_hidden) => self.is_seen = !is_hidden || self.asked.hidden,
            WindowEvent::CloseRequested => self.stop(events, Ok(())),
            WindowEvent::Resized(size) if size.width > 0 && size.height > 0 => {
                let scale = open.window.scale_factor();
                open.screen.fit(scale);
                open.engine.resize(size.into(), scale);
            }
            WindowEvent::Moved(_) | WindowEvent::ScaleFactorChanged { .. } => {
                // It may be on another screen now.
                open.canvas.set_period(period(&open.window));
            }
            WindowEvent::Focused(false) => {
                open.engine.let_go();
                open.capture(false);
                self.front(|f, s| f.pause(s));
            }
            WindowEvent::ModifiersChanged(held) => {
                let held = held.state();
                // The system keeps to itself which keys go up while this one is down.
                if held.super_key() {
                    open.engine.let_go();
                }
                open.held = held;
                if let Some(f) = &mut open.front {
                    f.held(egui::Modifiers {
                        alt: held.alt_key(),
                        ctrl: held.control_key(),
                        shift: held.shift_key(),
                        mac_cmd: held.super_key(),
                        command: held.super_key(),
                    });
                }
            }
            WindowEvent::KeyboardInput { event, .. } => {
                let PhysicalKey::Code(code) = event.physical_key else {
                    return;
                };
                let is_down = event.state == ElementState::Pressed;
                let held = open.held;
                if held.super_key() && held.control_key() && code == KeyCode::KeyF {
                    if is_down && !event.repeat {
                        open.turn_full();
                    }
                    return;
                }
                if code == KeyCode::Escape && is_down {
                    open.capture(false);
                }
                // They are called as in a browser.
                let name = format!("{code:?}");
                let (again, text) = (event.repeat, event.text.as_deref());
                let is_taken = self.front(|f, s| f.key(s, &name, is_down, again, text));
                // Of a key that goes up the engine always hears.
                if let Some(open) = &self.open
                    && !again
                    && (!is_down || !(is_taken.unwrap_or(false) || held.super_key()))
                {
                    open.engine.key(&name, is_down);
                }
            }
            WindowEvent::CursorMoved { position, .. } => {
                let to: LogicalPosition<f64> = position.to_logical(open.window.scale_factor());
                if let Some(f) = &mut open.front {
                    f.moved(to.into());
                }
            }
            WindowEvent::PinchGesture { delta, .. } if delta.is_finite() => {
                if let Some(f) = &mut open.front {
                    f.pinch(delta);
                }
            }
            WindowEvent::MouseInput { state, button, .. } => {
                if button == MouseButton::Left {
                    let is_down = state == ElementState::Pressed;
                    let is_taken = self.front(|f, s| f.button(s, is_down)).unwrap_or(false);
                    let Some(open) = &mut self.open else { return };
                    open.dragging = is_down && !is_taken;
                    if open.dragging && !open.captured {
                        open.capture(true);
                    }
                }
            }
            WindowEvent::MouseWheel { delta, .. } => {
                let by = match delta {
                    MouseScrollDelta::LineDelta(x, y) => [x, y].map(|v| f64::from(v) * 100.0),
                    MouseScrollDelta::PixelDelta(p) => {
                        p.to_logical::<f64>(open.window.scale_factor()).into()
                    }
                };
                if !open.front.as_mut().is_some_and(|f| f.wheel(by)) {
                    open.engine.wheel(by[1] as i32);
                }
            }
            _ => {}
        }
    }

    fn device_event(&mut self, _: &ActiveEventLoop, _: DeviceId, event: DeviceEvent) {
        let (Some(open), DeviceEvent::MouseMotion { delta }) = (&self.open, event) else {
            return;
        };
        if open.captured || open.dragging {
            let all = [self.rest[0] + delta.0, self.rest[1] + delta.1];
            let whole = all.map(f64::trunc);
            self.rest = [all[0] - whole[0], all[1] - whole[1]];
            open.engine.look(whole[0] as i32, whole[1] as i32);
        }
    }

    fn about_to_wait(&mut self, events: &ActiveEventLoop) {
        let mut until = stand::pump();
        if let Err(e) = self.care() {
            return self.stop(events, Err(e));
        }
        self.feel();
        if let Some(open) = &self.open
            && self.saved.heed(&mut self.heard.borrow_mut(), &open.engine)
        {
            self.shelf.hurry();
        }
        let mut again = Instant::now() + LOOK;
        if let Some(at) = self.go_on(events) {
            again = again.min(at);
        }
        until = Some(until.map_or(again, |u| u.min(again)));
        let Some(open) = &mut self.open else { return };
        open.canvas.set_dark(open.engine.is_dark());
        if let Some(player) = &mut self.player {
            let heard = self.heard.borrow();
            let mut s = scene(
                &open.window,
                &open.engine,
                &open.canvas,
                &mut self.saved,
                &heard,
            );
            let went = player.go_on(&mut s, open.front.as_mut());
            drop(heard);
            if let Some(to) = player.records.take() {
                eprintln!("app: no {} with a window", to.display());
            }
            if let Some([w, h]) = player.window.take() {
                let _ = open.window.request_inner_size(LogicalSize::new(w, h));
            }
            match went {
                Ok(false) => {
                    let tick = Instant::now() + TICK;
                    until = Some(until.map_or(tick, |u| u.min(tick)));
                }
                Ok(true) => return self.stop(events, Ok(())),
                Err(e) => return self.stop(events, Err(e)),
            }
        } else if let Some(m) = &mut self.music
            && let Some(loud) = open.front.as_ref().map_or(Some(1.0), Front::loudness)
        {
            let place = open.engine.place();
            m.go_on(Instant::now(), place.as_ref(), self.is_seen, loud);
        }
        let now = Instant::now();
        if self.shelf.is_due(now) {
            self.look();
            self.shelf.keep(now, &self.saved);
        }
        events.set_control_flow(until.map_or(ControlFlow::Wait, ControlFlow::WaitUntil));
    }

    fn exiting(&mut self, _: &ActiveEventLoop) {
        self.look();
        self.saved.starting = None;
        self.shelf.end(&self.saved);
        if self.hangs {
            // Nothing in this one can be put away in good order.
            if let (true, Ok(program)) = (self.goes_on, std::env::current_exe()) {
                let next = Command::new(program)
                    .args(std::env::args_os().skip(1))
                    .spawn();
                if let Err(e) = next {
                    eprintln!("app: can't start again: {e}");
                }
            }
            std::process::exit(1);
        }
        if let Some(open) = &self.open {
            leave(&open.engine);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_new_engine_loses_no_card_on_purpose() {
        let q = "world=world&lose_at=9,12&seed=1&lose_why=unknown";
        assert_eq!(without_losses(q), "world=world&seed=1");
    }

    #[test]
    fn a_thread_that_draws_nothing_hangs_only_when_it_should_draw() {
        let began = Instant::now();
        let at = |s| began + Duration::from_secs(s);
        let mut p = Pulse {
            beat: 0.0,
            since: began,
        };
        assert!(!p.stands(at(100), 0.0, true), "no first picture yet");
        assert!(!p.stands(at(101), 1.0, true));
        assert!(!p.stands(at(121), 1.0, true));
        assert!(p.stands(at(122), 1.0, true));
        assert!(!p.stands(at(123), 2.0, true), "it goes on");
        assert!(!p.stands(at(200), 2.0, false), "nobody sees it");
        assert!(!p.stands(at(201), 2.0, true));
        assert!(p.stands(at(221), 2.0, true));
    }
}
