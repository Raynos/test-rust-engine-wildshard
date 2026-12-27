//! Where a cook's time goes. A stage is told by the clock on the wall and by the seconds of all its threads, because on a
//! busy machine the first alone says little. Inside a stage named spans are added up over all threads.

use std::collections::BTreeMap;
use std::sync::Mutex;
use std::time::Instant;

static SPANS: Mutex<BTreeMap<&'static str, (u32, f64)>> = Mutex::new(BTreeMap::new());

/// Runs until it is dropped.
pub struct Span(&'static str, Instant);
pub fn span(name: &'static str) -> Span {
    Span(name, Instant::now())
}
impl Drop for Span {
    fn drop(&mut self) {
        if let Ok(mut all) = SPANS.lock() {
            let s = all.entry(self.0).or_default();
            *s = (s.0 + 1, s.1 + self.1.elapsed().as_secs_f64());
        }
    }
}

/// What ran since the last call, the longest first, in one line. Spans may lie inside others.
pub fn told() -> String {
    let all = SPANS.lock().map(|mut s| std::mem::take(&mut *s)).unwrap_or_default();
    let mut all: Vec<_> = all.into_iter().filter(|s| s.1.1 >= 0.05).collect();
    all.sort_by(|a, b| b.1.1.total_cmp(&a.1.1));
    all.iter().map(|(name, (n, s))| format!("{name} {s:.1} ({n})")).collect::<Vec<_>>().join(", ")
}

/// Seconds that all threads of this process have worked so far.
#[cfg(unix)]
pub fn worked() -> f64 {
    let mut u = std::mem::MaybeUninit::<libc::rusage>::zeroed();
    // SAFETY: `u` is a whole `rusage` for it to fill, and all zeros are a valid one if it doesn't.
    let u = unsafe {
        libc::getrusage(libc::RUSAGE_SELF, u.as_mut_ptr());
        u.assume_init()
    };
    let of = |t: libc::timeval| t.tv_sec as f64 + t.tv_usec as f64 / 1e6;
    of(u.ru_utime) + of(u.ru_stime)
}
#[cfg(not(unix))]
pub fn worked() -> f64 {
    0.0
}
