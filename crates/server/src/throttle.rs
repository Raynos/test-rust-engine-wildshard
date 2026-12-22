//! Shares one pretend connection between all downloads.

use std::sync::Mutex;
use std::time::{Duration, Instant};

pub struct Throttle {
    bytes_per_second: Option<f64>,
    pub latency: Duration,
    /// When the pretend line is next free.
    free_at: Mutex<Instant>,
}

impl Throttle {
    pub fn new(mbps: Option<f64>, latency: Duration) -> Self {
        Throttle {
            bytes_per_second: mbps.map(|m| m * 1e6 / 8.0),
            latency,
            free_at: Mutex::new(Instant::now()),
        }
    }

    /// How much to send at a time: small enough that a slow line stays smooth.
    pub fn chunk(&self) -> usize {
        match self.bytes_per_second {
            Some(b) => ((b / 100.0) as usize).clamp(512, 64 * 1024),
            None => 256 * 1024,
        }
    }

    /// Books time on the line for `bytes`, and says how long to wait before sending them.
    pub fn book(&self, bytes: usize, now: Instant) -> Duration {
        let Some(speed) = self.bytes_per_second else {
            return Duration::ZERO;
        };
        let mut free = self.free_at.lock().unwrap_or_else(|e| e.into_inner());
        *free = (*free).max(now) + Duration::from_secs_f64(bytes as f64 / speed);
        *free - now
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn two_downloads_share_the_line() {
        let t = Throttle::new(Some(8.0), Duration::ZERO); // one million bytes a second
        let now = Instant::now();
        assert_eq!(t.book(500_000, now).as_millis(), 500);
        assert_eq!(t.book(500_000, now).as_millis(), 1000);
        let later = now + Duration::from_secs(5);
        assert_eq!(
            t.book(100_000, later).as_millis(),
            100,
            "idle time isn't saved up"
        );
    }

    #[test]
    fn no_limit_means_no_wait() {
        let t = Throttle::new(None, Duration::ZERO);
        assert_eq!(t.book(1 << 30, Instant::now()), Duration::ZERO);
    }
}
