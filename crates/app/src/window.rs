//! The window: its keys and its mouse go to the engine, and the engine draws into it.

use std::cell::RefCell;
use std::rc::Rc;
use std::sync::Arc;
use std::time::{Duration, Instant};

use client::native::Engine;
use stand::Canvas;
use winit::application::ApplicationHandler;
use winit::dpi::LogicalSize;
use winit::event::{
    DeviceEvent, DeviceId, ElementState, MouseButton, MouseScrollDelta, WindowEvent,
};
use winit::event_loop::{ActiveEventLoop, ControlFlow, EventLoop};
use winit::keyboard::{KeyCode, PhysicalKey};
use winit::platform::macos::{ActivationPolicy, EventLoopBuilderExtMacOS};
use winit::window::{CursorGrabMode, Window, WindowId};

use crate::Asked;
use crate::music::Music;
use crate::play::{Heard, Player, leave};

const TITLE: &str = "Engine 2";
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
    /// Has the mouse to itself.
    captured: bool,
    dragging: bool,
}

struct App {
    asked: Asked,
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
    if asked.hidden {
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
    let is_play = player.is_none() && !asked.hidden;
    let music = is_play.then(|| Music::new(&asked.data, asked.volume));
    let mut app = App {
        asked,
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
        let how = Window::default_attributes()
            .with_title(TITLE)
            .with_inner_size(LogicalSize::new(w, h))
            .with_visible(!self.asked.hidden)
            .with_active(!self.asked.hidden);
        let window = Arc::new(events.create_window(how).map_err(|e| e.to_string())?);
        let surface = stand::instance().create_surface(window.clone());
        let surface = surface.map_err(|e| e.to_string())?;
        let size: [u32; 2] = window.inner_size().into();
        let canvas = Canvas::new(Some(surface), size, period(&window));
        let heard = self.heard.clone();
        let hear = move |s| heard.borrow_mut().hear(s);
        let engine = Engine::start(&canvas, size, &self.asked.query, hear)?;
        Ok(Open {
            window,
            canvas,
            engine,
            captured: false,
            dragging: false,
        })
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
                open.engine.resize(size.into());
            }
            WindowEvent::Moved(_) | WindowEvent::ScaleFactorChanged { .. } => {
                // It may be on another screen now.
                open.canvas.set_period(period(&open.window));
            }
            WindowEvent::Focused(false) => {
                open.engine.let_go();
                open.capture(false);
            }
            WindowEvent::KeyboardInput { event, .. } if !event.repeat => {
                let PhysicalKey::Code(code) = event.physical_key else {
                    return;
                };
                let is_down = event.state == ElementState::Pressed;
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
        events.set_control_flow(until.map_or(ControlFlow::Wait, ControlFlow::WaitUntil));
    }

    fn exiting(&mut self, _: &ActiveEventLoop) {
        if let Some(open) = &self.open {
            leave(&open.engine);
        }
    }
}
