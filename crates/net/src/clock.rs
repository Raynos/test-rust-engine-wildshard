//! One time for all pages, so that a ferry is at the same place for everybody. It is the server's. A message says
//! when it was sent, but not how long it took. So the server's news and its answers to a page's own asks are laid
//! side by side: what is lost on the way there and on the way back is as good as the same, and cancels out.

/// Seconds after which a sea begins its waves anew: each of them fits into it a whole number of times. The server's clock
/// starts at the computer's place in this round, so pages can guess it before the server has answered.
pub const ROUND: f64 = 1200.0;

/// By so many milliseconds a second the shortest way ever seen counts for less, since clocks run apart.
const CREEPS: f64 = 0.1;
/// By this part the world's clock runs faster or slower, until it is right.
const BENDS: f64 = 0.03;
/// More seconds than that are made up at once: the page was asleep.
const JUMPS: f64 = 1.0;

/// The shortest of late, in milliseconds, and when the last came.
#[derive(Clone, Copy, Default)]
struct Shortest(Option<(f64, f64)>);
impl Shortest {
    fn hear(&mut self, took: f64, here: f64) {
        let least = match self.0 {
            Some((least, when)) => took.min(least + CREEPS * ((here - when) / 1000.0).max(0.0)),
            None => took,
        };
        self.0 = Some((least, here));
    }
}

/// What a page knows of the server's clock. All in milliseconds; `here` is the page's own.
#[derive(Clone, Copy, Default)]
pub struct Shared {
    /// From the server's clock to ours, and from ours to the server's: each is how long the way was, one with
    /// what the clocks are apart, the other without it.
    down: Shortest,
    up: Shortest,
}
impl Shared {
    /// Anything that the server said at `server`, and that came at `here`.
    pub fn hear(&mut self, server: f64, here: f64) {
        self.down.hear(here - server, here);
    }
    /// It read at `server` what was asked at `sent`.
    pub fn answer(&mut self, server: f64, sent: f64, here: f64) {
        self.up.hear(server - sent, here);
        self.hear(server, here);
    }
    /// The server's clock, once it has answered.
    pub fn at(&self, here: f64) -> Option<f64> {
        let (down, up) = (self.down.0?.0, self.up.0?.0);
        Some(here - (down - up) / 2.0)
    }
}

/// How far the world's clock is ahead of the page's own, in seconds. It is right from the first answer on, and after
/// that bends towards the server's so little that nobody sees it. It never goes back, but for those jumps.
#[derive(Clone, Copy, Debug, Default)]
pub struct Follows {
    pub ahead: f64,
    has_joined: bool,
}
impl Follows {
    /// Once a picture, `dt` seconds after the last. `own`: the page's clock now. `server`: `Shared::at`, in seconds.
    /// Without it, it goes on as it went.
    pub fn go(&mut self, own: f64, dt: f64, server: Option<f64>) -> f64 {
        let off = server.map_or(0.0, |s| s - own - self.ahead);
        self.ahead += if server.is_some() && !self.has_joined || off.abs() > JUMPS {
            off
        } else {
            off.clamp(-BENDS * dt, BENDS * dt)
        };
        self.has_joined = server.is_some();
        own + self.ahead
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn it_jumps_once_and_then_only_bends() {
        let dt = 1.0 / 120.0;
        let (mut f, mut own) = (Follows::default(), 10.0);
        assert_eq!(f.go(own, dt, None), 10.0, "alone, the page's own");
        let mut was = f.go(own, dt, Some(5000.0));
        assert_eq!(was, 5000.0);
        // Then it turns out to be 25 ms less, and later the server is gone.
        for i in 1..240 {
            own += dt;
            let real = 5000.0 - 0.025 + f64::from(i) * dt;
            let now = f.go(own, dt, (i < 200).then_some(real));
            let ran = (now - was) / dt;
            assert!((0.9699..1.0301).contains(&ran), "{ran}");
            assert!(i < 101 || (now - real).abs() < 1e-6, "{i}: {}", now - real);
            was = now;
        }
        // Another server, and a page that slept.
        own += dt;
        assert!((f.go(own, dt, Some(3.0)) - 3.0).abs() < 1e-9);
        assert!((f.go(own + dt, dt, Some(60.0)) - 60.0).abs() < 1e-9);
    }
}
