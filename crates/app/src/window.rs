//! The window: its keys and its mouse go to the engine, and the engine draws into it.

use std::cell::RefCell;
use std::rc::Rc;
use std::sync::Arc;
use std::time::{Duration, Instant};

use client::native::Engine;
use stand::Canvas;
use winit::application::ApplicationHandler;
use winit::dpi::{LogicalPosition, LogicalSize};
use winit::event::{
    DeviceEvent, DeviceId, ElementState, MouseButton, MouseScrollDelta, WindowEvent,
};
use winit::event_loop::{ActiveEventLoop, ControlFlow, EventLoop};
use winit::keyboard::{KeyCode, ModifiersState, PhysicalKey};
use winit::platform::macos::{ActivationPolicy, EventLoopBuilderExtMacOS};
use winit::window::{CursorGrabMode, Fullscreen, Window, WindowId, WindowLevel};

use crate::Asked;
use crate::music::Music;
use crate::play::{Heard, Player, leave};
use crate::saved::{Frame, Saved, Shelf};
use crate::screen::{Beating, Screen};

const TITLE: &str = "Wildshard";
/// Between two pictures if the screen doesn't say how many it shows.
const PERIOD: Duration = Duration::from_nanos(1_000_000_000 / 60);
/// So often it is looked whether the picture has to be dark. A wind goes 1.5 m in that time.
const LOOK: Duration = Duration::from_millis(50);
/// So often a test's steps go on.
const TICK: Duration = Duration::from_millis(2);
/// So long a word about a key stays.
const NOTE: Duration = Duration::from_secs(3);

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
    dragging: bool,
    held: ModifiersState,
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
    /// What stands in the title, and until when if it goes by itself.
    said: (String, Option<Instant>),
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
        said: (TITLE.into(), None),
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
                .with_position(LogicalPosition::from(f.at))
                .with_inner_size(LogicalSize::from(f.size));
        }
        if self.saved.is_full && is_seen {
            how = how.with_fullscreen(Some(Fullscreen::Borderless(None)));
        }
        let window = Arc::new(events.create_window(how).map_err(|e| e.to_string())?);
        let screen = Screen::new(&window)?;
        let surface = screen.surface()?;
        let size: [u32; 2] = window.inner_size().into();
        let canvas = Canvas::new(Some(surface), size, period(&window));
        let heard = self.heard.clone();
        let hear = move |s| heard.borrow_mut().hear(s);
        let query = self.asked.query.clone() + &self.saved.options();
        let engine = Engine::start(&canvas, size, &query, hear)?;
        engine.resize(size, window.scale_factor());
        if self.asked.saved.is_some() {
            self.saved.tell(&engine);
        }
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
            dragging: false,
            held: ModifiersState::default(),
        })
    }
    /// What is to be remembered, as it is now.
    fn look(&mut self) {
        let Some(open) = &self.open else { return };
        self.saved.look(&open.engine);
        if let Some(m) = &self.music {
            self.saved.music = m.volume();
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
    /// Says it in the title, for a while or until something else is said.
    fn say(&mut self, text: &str, long: Option<Duration>) {
        let until = long.map(|l| Instant::now() + l);
        if self.said.0 != text {
            let is_title = text == TITLE;
            let whole = if is_title {
                text.into()
            } else {
                format!("{TITLE}: {text}")
            };
            if let Some(open) = &self.open {
                open.window.set_title(&whole);
            }
        }
        self.said = (text.into(), until);
    }
    /// What the player should know now.
    fn tell(&mut self) {
        let now = Instant::now();
        let error = self.heard.borrow().error.clone();
        if let Some(e) = error {
            // The window stays, so that one can read why there is no picture.
            if self.said.0 != e {
                eprintln!("app: {e}");
                self.say(&e, None);
            }
        } else if self.said.1.is_none_or(|t| t <= now) {
            let hint = self.open.as_ref().and_then(|o| o.engine.hint());
            self.say(hint.unwrap_or(TITLE), None);
        }
    }
    fn stop(&mut self, events: &ActiveEventLoop, end: Result<(), String>) {
        self.end = end;
        events.exit();
    }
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

/// The key's name in a browser.
fn name(k: KeyCode) -> Option<&'static str> {
    Some(match k {
        KeyCode::KeyW => "KeyW",
        KeyCode::KeyA => "KeyA",
        KeyCode::KeyS => "KeyS",
        KeyCode::KeyD => "KeyD",
        KeyCode::KeyQ => "KeyQ",
        KeyCode::KeyE => "KeyE",
        KeyCode::KeyN => "KeyN",
        KeyCode::KeyF => "KeyF",
        KeyCode::KeyB => "KeyB",
        KeyCode::KeyH => "KeyH",
        KeyCode::KeyP => "KeyP",
        KeyCode::KeyV => "KeyV",
        KeyCode::Space => "Space",
        KeyCode::ShiftLeft => "ShiftLeft",
        KeyCode::ShiftRight => "ShiftRight",
        _ => return None,
    })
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
        let mut says = None;
        match event {
            WindowEvent::Occluded(is_hidden) => self.is_seen = !is_hidden,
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
            }
            WindowEvent::ModifiersChanged(held) => {
                let held = held.state();
                // The system keeps to itself which keys go up while this one is down.
                if held.super_key() {
                    open.engine.let_go();
                }
                open.held = held;
            }
            WindowEvent::KeyboardInput { event, .. } if !event.repeat => {
                let PhysicalKey::Code(code) = event.physical_key else {
                    return;
                };
                let is_down = event.state == ElementState::Pressed;
                let held = open.held;
                if held.super_key() {
                    if is_down && held.control_key() && code == KeyCode::KeyF {
                        open.turn_full();
                    }
                    return;
                }
                if code == KeyCode::Escape && is_down {
                    open.capture(false);
                }
                if let Some(name) = name(code) {
                    open.engine.key(name, is_down);
                }
                let louder = match code {
                    KeyCode::Equal | KeyCode::NumpadAdd => 0.1,
                    KeyCode::Minus | KeyCode::NumpadSubtract => -0.1,
                    _ => 0.0,
                };
                if let (Some(m), true) = (&mut self.music, is_down && louder != 0.0) {
                    says = Some(format!("music {:.0}", m.louder(louder) * 100.0));
                }
                if code == KeyCode::KeyC && is_down {
                    says = Some(open.engine.next_hero().into());
                }
            }
            WindowEvent::MouseInput { state, button, .. } => {
                if button == MouseButton::Left {
                    open.dragging = state == ElementState::Pressed;
                    if open.dragging && !open.captured {
                        open.capture(true);
                    }
                }
            }
            WindowEvent::MouseWheel { delta, .. } => {
                let by = match delta {
                    MouseScrollDelta::LineDelta(_, y) => f64::from(y) * 100.0,
                    MouseScrollDelta::PixelDelta(p) => p.y,
                };
                open.engine.wheel(by as i32);
            }
            _ => {}
        }
        if let Some(text) = says {
            self.say(&text, Some(NOTE));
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
        let Some(open) = &self.open else { return };
        open.canvas.set_dark(open.engine.is_dark());
        let again = Instant::now() + LOOK;
        until = Some(until.map_or(again, |u| u.min(again)));
        if let Some(player) = &mut self.player {
            let went = player.go_on(&open.engine, &open.canvas, &self.heard.borrow());
            match went {
                Ok(false) => {
                    let tick = Instant::now() + TICK;
                    until = Some(until.map_or(tick, |u| u.min(tick)));
                }
                Ok(true) => return self.stop(events, Ok(())),
                Err(e) => return self.stop(events, Err(e)),
            }
        } else {
            if let Some(m) = &mut self.music {
                m.go_on(Instant::now(), open.engine.place().as_ref(), self.is_seen);
            }
            self.tell();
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
        self.shelf.end(&self.saved);
        if let Some(open) = &self.open {
            leave(&open.engine);
        }
    }
}
