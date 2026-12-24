//! The screen itself: it says when the next picture is due, and when each one was really shown.
//!
//! The engine draws one picture for each beat of the screen, and moves the world by the time between two
//! beats. A clock of our own would drift against the screen's, and now and then one picture would stay
//! for two beats although it was drawn in time.

use std::ptr::NonNull;
use std::sync::{Arc, Mutex, PoisonError};
use std::time::{Duration, Instant};

use block2::RcBlock;
use objc2::rc::Retained;
use objc2::runtime::{AnyObject, NSObject, ProtocolObject};
use objc2::{AnyThread, DefinedClass, define_class, msg_send, sel};
use objc2_core_foundation::CGRect;
use objc2_foundation::{NSRunLoop, NSRunLoopCommonModes, NSString};
use objc2_metal::MTLDrawable;
use objc2_quartz_core::{
    CAAction, CAAutoresizingMask, CACurrentMediaTime, CADisplayLink, CALayer, CAMetalDrawable,
    CAMetalLayer, CATransaction,
};
use stand::Canvas;
use winit::raw_window_handle::{HasWindowHandle, RawWindowHandle};
use winit::window::Window;

/// How long pictures stood on the screen.
#[derive(Debug, Default)]
pub struct Shown {
    /// When the last one came, in the system's seconds.
    last: f64,
    /// Between two beats, in seconds.
    period: f64,
    pub pictures: u64,
    /// Beats that showed the picture before once more, because the next one wasn't there.
    pub missed: u64,
    /// Drawn, but never seen.
    pub dropped: u64,
    /// The longest one, in seconds.
    pub longest: f64,
    /// When something was missed, in the system's seconds, and how many beats.
    late: Vec<(f64, u64)>,
}
static SHOWN: Mutex<Shown> = Mutex::new(Shown {
    last: 0.0,
    period: 0.0,
    pictures: 0,
    missed: 0,
    dropped: 0,
    longest: 0.0,
    late: Vec::new(),
});
/// A longer pause than this is a window that nobody saw.
const PAUSE: f64 = 2.0;
const MOST: usize = 10_000;

impl Shown {
    /// The next picture was seen at this time, or never if it is 0.
    fn at(&mut self, now: f64) {
        if now <= 0.0 {
            self.dropped += 1;
            return;
        }
        let long = now - std::mem::replace(&mut self.last, now);
        self.pictures += 1;
        if self.pictures == 1 || self.period <= 0.0 || long > PAUSE {
            return;
        }
        self.longest = self.longest.max(long);
        let missed = ((long / self.period).round() as u64).saturating_sub(1);
        self.missed += missed;
        if missed > 0 && self.late.len() < MOST {
            self.late.push((now, missed));
        }
    }
    fn say(&self) -> String {
        let first = self.late.iter().take(40);
        let late: Vec<String> = first
            .map(|(at, n)| format!("{:.1}s:{n}", at - self.last))
            .collect();
        format!(
            "{} pictures at {:.2}/s, {} beats missed, {} pictures never seen, longest {:.1} ms{}{}",
            self.pictures,
            if self.period > 0.0 {
                1.0 / self.period
            } else {
                0.0
            },
            self.missed,
            self.dropped,
            self.longest * 1000.0,
            if late.is_empty() { "" } else { "; late at " },
            late.join(" ")
        )
    }
}
fn shown<T>(f: impl FnOnce(&mut Shown) -> T) -> T {
    f(&mut SHOWN.lock().unwrap_or_else(PoisonError::into_inner))
}
/// What was shown since the last time somebody asked, in one line.
pub fn report() -> String {
    shown(|s| {
        let text = s.say();
        *s = Shown {
            last: s.last,
            period: s.period,
            ..Default::default()
        };
        text
    })
}

define_class!(
    /// The layer that wgpu draws into. It hears of each picture when it was seen.
    // SAFETY: a CAMetalLayer may be subclassed, and nothing is kept in this one.
    #[unsafe(super(CAMetalLayer, CALayer, NSObject))]
    #[name = "WildshardLayer"]
    struct Layer;

    impl Layer {
        #[unsafe(method_id(nextDrawable))]
        fn next_drawable(&self) -> Option<Retained<ProtocolObject<dyn CAMetalDrawable>>> {
            // SAFETY: the signature is that of the method above it.
            let next: Option<Retained<ProtocolObject<dyn CAMetalDrawable>>> =
                unsafe { msg_send![super(self), nextDrawable] };
            if let Some(d) = &next {
                let seen = RcBlock::new(|d: NonNull<ProtocolObject<dyn MTLDrawable>>| {
                    // SAFETY: Metal hands over the picture for as long as the block runs.
                    let at = unsafe { d.as_ref() }.presentedTime();
                    shown(|s| s.at(at));
                });
                // SAFETY: Metal copies the block, and it holds nothing.
                unsafe { d.addPresentedHandler(RcBlock::as_ptr(&seen)) };
            }
            next
        }
        /// It follows the window at once, and doesn't swim after it.
        #[unsafe(method_id(actionForKey:))]
        fn action(&self, _key: &NSString) -> Option<Retained<ProtocolObject<dyn CAAction>>> {
            None
        }
    }
);

struct Beats {
    canvas: Arc<Canvas>,
}
define_class!(
    // SAFETY: NSObject asks nothing of who stands on it.
    #[unsafe(super(NSObject))]
    #[name = "WildshardBeats"]
    #[ivars = Beats]
    struct Ticker;

    impl Ticker {
        #[unsafe(method(tick:))]
        fn tick(&self, link: &CADisplayLink) {
            let ago = (CACurrentMediaTime() - link.timestamp()).clamp(0.0, 1.0);
            let period = link.duration();
            if period > 0.0 {
                shown(|s| s.period = period);
            }
            let at = Instant::now().checked_sub(Duration::from_secs_f64(ago));
            self.ivars().canvas.beat(at.unwrap_or_else(Instant::now));
        }
    }
);

/// The window's view. The system frees it with the window.
fn view(window: &Window) -> Result<Retained<NSObject>, String> {
    let handle = window.window_handle().map_err(|e| e.to_string())?;
    let RawWindowHandle::AppKit(h) = handle.as_raw() else {
        return Err("this is no window of a Mac".into());
    };
    // SAFETY: winit's own view, and it lives as long as the window.
    let view = unsafe { Retained::retain(h.ns_view.as_ptr().cast::<NSObject>()) };
    view.ok_or("the window has no view".into())
}

fn surface(layer: &CAMetalLayer) -> Result<stand::Surface<'static>, String> {
    let layer = std::ptr::from_ref(layer).cast_mut().cast();
    let target = stand::SurfaceTargetUnsafe::CoreAnimationLayer(layer);
    // SAFETY: it is a CAMetalLayer, and wgpu holds on to it.
    unsafe { stand::instance().create_surface_unsafe(target) }.map_err(|e| e.to_string())
}

/// The place in the window where the pictures go. Only on the window's own thread.
pub struct Screen {
    layer: Retained<Layer>,
    /// Before it, for the menu. Hidden while there is none, so that the system can hand the picture
    /// straight to the screen.
    glass: Retained<CAMetalLayer>,
    view: Retained<NSObject>,
}
impl Screen {
    pub fn new(window: &Window) -> Result<Screen, String> {
        let view = view(window)?;
        // SAFETY: a plain `init`, and messages of NSView with the signatures of its header.
        let layer: Retained<Layer> =
            unsafe { msg_send![super(Layer::alloc().set_ivars(())), init] };
        let below: Option<Retained<CALayer>> = unsafe {
            let _: () = msg_send![&*view, setWantsLayer: true];
            msg_send![&*view, layer]
        };
        let below = below.ok_or("the window's view has no layer")?;
        let both = CAAutoresizingMask::LayerWidthSizable | CAAutoresizingMask::LayerHeightSizable;
        layer.setAutoresizingMask(both);
        below.addSublayer(&layer);
        let glass = CAMetalLayer::new();
        glass.setAutoresizingMask(both);
        glass.setOpaque(false);
        glass.setHidden(true);
        below.addSublayer(&glass);
        let screen = Screen { layer, glass, view };
        screen.fit(window.scale_factor());
        Ok(screen)
    }
    /// The window is another size, or on a screen with other pixels.
    pub fn fit(&self, scale: f64) {
        // SAFETY: a message of NSView with the signature of its header.
        let bounds: CGRect = unsafe { msg_send![&*self.view, bounds] };
        // Not in a slow way of the system's own.
        CATransaction::begin();
        CATransaction::setDisableActions(true);
        for layer in [&**self.layer, &self.glass] {
            layer.setFrame(bounds);
            layer.setContentsScale(scale);
        }
        CATransaction::commit();
    }
    pub fn show_glass(&self, on: bool) {
        if self.glass.isHidden() == on {
            CATransaction::begin();
            CATransaction::setDisableActions(true);
            self.glass.setHidden(!on);
            CATransaction::commit();
        }
    }
    pub fn surface(&self) -> Result<stand::Surface<'static>, String> {
        surface(&self.layer)
    }
    pub fn glass(&self) -> Result<stand::Glass, String> {
        stand::Glass::new(surface(&self.glass)?)
    }
    /// From now on the canvas hears each beat of whatever screen the window is on. While nobody can see
    /// the window there are none.
    pub fn beats_for(&self, canvas: &Arc<Canvas>) -> Result<Beating, String> {
        let canvas = canvas.clone();
        let ticker = Ticker::alloc().set_ivars(Beats { canvas });
        // SAFETY: NSObject's `init`; then a message of NSView, since macOS 14, and the link keeps the
        // ticker, whose `tick:` takes the link.
        let link: Option<Retained<CADisplayLink>> = unsafe {
            let ticker: Retained<Ticker> = msg_send![super(ticker), init];
            let target: &AnyObject = &ticker;
            msg_send![&*self.view, displayLinkWithTarget: target, selector: sel!(tick:)]
        };
        let link = Beating(link.ok_or("the screen gives no beat")?);
        let theirs = Beating(link.0.clone());
        // A thread of its own: the window's may be busy with a menu or with being moved.
        let run = move || theirs.run();
        let thread = std::thread::Builder::new().name("screen".into()).spawn(run);
        thread.map_err(|e| e.to_string())?;
        Ok(link)
    }
    /// For tests on a real screen: there, but so thin that nobody sees it, and it takes neither mouse
    /// nor keyboard.
    pub fn haunt(&self) {
        // SAFETY: messages of NSView and NSWindow with the signatures of their headers.
        unsafe {
            let window: Option<Retained<NSObject>> = msg_send![&*self.view, window];
            let Some(window) = window else { return };
            let _: () = msg_send![&*window, setAlphaValue: 0.01f64];
            let _: () = msg_send![&*window, setIgnoresMouseEvents: true];
            let _: () = msg_send![&*window, setHasShadow: false];
            let _: () = msg_send![&*window, orderFrontRegardless];
        }
    }
}

/// The screen's beats, until it is dropped.
pub struct Beating(Retained<CADisplayLink>);
// SAFETY: a display link may be put on the run loop of any thread, and stopped from any other.
unsafe impl Send for Beating {}
impl Beating {
    /// Only comes back once the link is stopped.
    fn run(self) {
        stand::hurry();
        let here = NSRunLoop::currentRunLoop();
        // SAFETY: the run loop is this thread's own.
        unsafe { self.0.addToRunLoop_forMode(&here, NSRunLoopCommonModes) };
        here.run();
    }
}
impl Drop for Beating {
    fn drop(&mut self) {
        self.0.invalidate();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_missed_beat_is_counted_and_a_pause_is_not() {
        let mut s = Shown {
            period: 1.0 / 120.0,
            ..Default::default()
        };
        let mut now = 50.0;
        for beats in [1, 1, 1, 2, 1, 4, 1, 600, 1] {
            // The screen's own clock isn't quite even.
            now += f64::from(beats) / 120.0 + 0.0002;
            s.at(now);
        }
        s.at(0.0);
        assert_eq!((s.pictures, s.missed, s.dropped), (9, 1 + 3, 1));
        assert!((s.longest - 4.0 / 120.0).abs() < 0.001);
        assert!(s.say().contains("4 beats missed"));
    }
}
