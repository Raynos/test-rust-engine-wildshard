//! The end of the program. Whatever hangs in it then, a thread or the card, it is over at once.

use std::time::Duration;

/// The longest that quitting takes, and what the card may take of that.
const ALL: Duration = Duration::from_millis(900);
pub const CARD: Duration = Duration::from_millis(200);

/// Does the last things, what is to be kept first, and ends the program. If they take too long it ends without them.
pub fn quit(code: i32, last: impl FnOnce()) -> ! {
    std::thread::spawn(move || {
        std::thread::sleep(ALL);
        end(code)
    });
    last();
    end(code)
}
/// Nothing that the system's own parts do at the end of a program is waited for: other threads still use them.
fn end(code: i32) -> ! {
    // SAFETY: it never comes back, and nobody has to be told.
    unsafe { libc::_exit(code) }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::saved::{Saved, Shelf};
    use std::process::{Command, Stdio};
    use std::time::Instant;

    const FILE: &str = "WILDSHARD_TEST_QUITS";
    fn stood() -> Saved {
        Saved {
            hero: "courier".into(),
            ..Saved::default()
        }
    }

    /// Only when the test below starts this program once more.
    #[test]
    fn quits() {
        let Some(file) = std::env::var_os(FILE) else {
            return;
        };
        let (mut shelf, _) = Shelf::open(Some(file.into()));
        shelf.hangs();
        quit(7, || {
            shelf.end(&stood());
            loop {
                std::thread::park();
            }
        });
    }

    #[test]
    fn it_ends_although_everything_hangs_and_keeps_the_place() {
        let folder = std::env::temp_dir().join(format!("wildshard-quits-{}", std::process::id()));
        let file = folder.join("saved.json");
        let began = Instant::now();
        let mut other = Command::new(std::env::current_exe().unwrap())
            .args(["--exact", "quit::tests::quits"])
            .env(FILE, &file)
            .stdout(Stdio::null())
            .spawn()
            .unwrap();
        let ended = loop {
            if let Some(how) = other.try_wait().unwrap() {
                break Some(how);
            }
            if began.elapsed() > Duration::from_secs(5) {
                other.kill().unwrap();
                break None;
            }
            std::thread::sleep(Duration::from_millis(5));
        };
        let long = began.elapsed();
        assert_eq!(ended.and_then(|e| e.code()), Some(7), "after {long:?}");
        assert!(long < ALL * 2, "{long:?}");
        assert_eq!(Shelf::open(Some(file)).1, stood());
        std::fs::remove_dir_all(folder).unwrap();
    }
}
