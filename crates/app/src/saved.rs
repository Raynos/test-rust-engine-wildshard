//! What the program remembers from one time to the next: where one stood, as whom, the window and the
//! settings. It is written every few seconds, so a crash costs no more than those.

use std::fs::{self, File};
use std::hash::{BuildHasher, RandomState};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use crate::play::Heard;
use client::native::{Before, Engine};
use client::report::Now;
use serde::{Deserialize, Serialize};

const EVERY: Duration = Duration::from_secs(5);
/// At the end the one who writes may take so long to get done.
const PATIENCE: Duration = Duration::from_millis(300);
/// `Now::Way`.
const NOCLIP: f64 = 0.0;
const WALKING: f64 = 2.0;
/// A window smaller than this is no window.
const LEAST: [f64; 2] = [400.0, 300.0];

/// The window in the points of the screens, while it doesn't fill one.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Frame {
    pub at: [f64; 2],
    pub size: [f64; 2],
}
impl Frame {
    /// Whether somebody could take it by its title on one of these screens: each is a place and a size.
    pub fn can_be_seen(&self, screens: &[[[f64; 2]; 2]]) -> bool {
        let title = [self.at[0] + self.size[0] / 2.0, self.at[1] + 10.0];
        let is_on =
            |s: &[[f64; 2]; 2]| (0..2).all(|i| (0.0..s[1][i]).contains(&(title[i] - s[0][i])));
        self.size[0] >= LEAST[0] && self.size[1] >= LEAST[1] && screens.iter().any(is_on)
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Saved {
    /// Cell, metres in it, and the way one looks: `client::params::Params::at`.
    pub at: Option<[f64; 7]>,
    pub walks: bool,
    pub noclip: bool,
    /// Whom one is on foot, as `Engine::be` takes it.
    pub hero: String,
    /// What others read over one's head.
    pub name: String,
    /// How fast the mouse turns the camera.
    pub mouse: f64,
    /// From 0 to 1.
    pub music: f32,
    /// Numbers in the corner.
    pub numbers: bool,
    pub window: Option<Frame>,
    pub is_full: bool,
    /// What the engine wants to know the next time about the graphics card.
    pub card: Option<String>,
    /// How much of the card a start takes whose picture isn't there yet.
    pub starting: Option<String>,
    /// So many starts, one after the other, ended before their picture was there.
    pub died: u32,
}

impl Default for Saved {
    fn default() -> Saved {
        Saved {
            at: None,
            walks: false,
            noclip: true,
            hero: "auto".into(),
            name: String::new(),
            mouse: 1.0,
            music: crate::music::VOLUME,
            numbers: true,
            window: None,
            is_full: false,
            card: None,
            starting: None,
            died: 0,
        }
    }
}
/// Of one such start somebody may have been the reason, or a power cut. After two the engine takes less.
const DIED: u32 = 2;
/// `Now::State`: running, and done.
pub const WHOLE: [f64; 2] = [1.0, 2.0];

impl Saved {
    /// What the file says, as far as it makes sense.
    fn read(text: &str) -> Saved {
        let mut s: Saved = serde_json::from_str(text).unwrap_or_default();
        s.mouse = s.mouse.clamp(0.2, 3.0);
        s.music = s.music.clamp(0.0, 1.0);
        s.died = if s.starting.is_some() { s.died + 1 } else { 0 };
        s
    }

    /// The options that start the engine where one was, for behind those that are there already.
    pub fn options(&self) -> String {
        let mut all = String::new();
        if let Some(at) = &self.at {
            let at = at.map(|v| v.to_string()).join(",");
            all += &format!("&at={at}");
            all += if self.walks { "&walk=1" } else { "" };
            all += if self.noclip { "" } else { "&noclip=0" };
        }
        all
    }

    /// For the start of an engine.
    pub fn before(&self) -> Before {
        Before {
            known: self.card.clone(),
            died: self.starting.clone().filter(|_| self.died >= DIED),
        }
    }
    /// What the engine has said about the card. True if that has to be kept at once.
    pub fn heed(&mut self, heard: &mut Heard, engine: &Engine) -> bool {
        self.heed_all(heard, WHOLE.contains(&engine.now(Now::State)))
    }
    fn heed_all(&mut self, heard: &mut Heard, is_whole: bool) -> bool {
        // Also with the same size as the last time: how many starts have died is new then.
        let is_start = heard.pools.is_some();
        let was = (self.card.clone(), self.starting.clone());
        self.card = heard.known.take().or(self.card.take());
        self.starting = heard.pools.take().or(self.starting.take());
        if is_whole || heard.error.is_some() {
            (self.starting, self.died) = (None, 0);
        }
        is_start || was != (self.card.clone(), self.starting.clone())
    }

    /// Tells a new engine who one is.
    pub fn tell(&mut self, engine: &Engine) {
        engine.mouse_speed(self.mouse);
        if !engine.be(&self.hero) {
            self.hero = Saved::default().hero;
        }
        let name = engine.call_me(&self.name);
        self.name = name.unwrap_or_else(|| {
            let name = some_name();
            engine.call_me(&name);
            name
        });
    }

    /// Tells the engine what somebody has set in the menu since `was`.
    pub fn tell_new(&self, was: &Saved, engine: &Engine) {
        if was.mouse != self.mouse {
            engine.mouse_speed(self.mouse);
        }
        if was.hero != self.hero {
            engine.be(&self.hero);
        }
    }

    /// Where the player is now.
    pub fn look(&mut self, engine: &Engine) {
        let Some([_, at @ ..]) = engine.pose() else {
            return;
        };
        if at.iter().all(|v| v.is_finite()) {
            self.at = Some(at);
            let way = engine.now(Now::Way);
            self.walks = way == WALKING;
            self.noclip = way == NOCLIP;
        }
    }
}

/// Two words by chance, until one writes something else. The same words as in the page.
fn some_name() -> String {
    let page = include_str!("../../../web/menu.js");
    let words = page.split_once("saved.name = `").map_or("", |p| p.1);
    let mut lists = words.split("one([").skip(1).filter_map(|l| {
        let list: Vec<&str> = l.split_once("])")?.0.split(", ").collect();
        let one = RandomState::new().hash_one(0u8) as usize % list.len();
        Some(list[one].trim_matches('"').to_string())
    });
    let two: Vec<String> = lists.by_ref().take(2).collect();
    two.join(" ")
}

/// `~/Library/Application Support/Wildshard`, or for tests what WILDSHARD_FOLDER names, so that they never touch
/// what a player keeps.
pub fn folder() -> Option<PathBuf> {
    if let Some(own) = std::env::var_os("WILDSHARD_FOLDER").filter(|f| !f.is_empty()) {
        return Some(own.into());
    }
    let home = PathBuf::from(std::env::var_os("HOME")?);
    Some(home.join("Library/Application Support/Wildshard"))
}

/// The file. Without one nothing is kept.
pub struct Shelf {
    file: Option<PathBuf>,
    lies: Option<Saved>,
    next: Instant,
    writer: Option<JoinHandle<()>>,
}
impl Shelf {
    pub fn open(file: Option<PathBuf>) -> (Shelf, Saved) {
        let text = file.as_ref().and_then(|f| fs::read_to_string(f).ok());
        let saved = text.map_or(Saved::default(), |t| Saved::read(&t));
        let shelf = Shelf {
            file,
            lies: None,
            next: Instant::now() + EVERY,
            writer: None,
        };
        (shelf, saved)
    }
    /// Something mustn't be lost.
    pub fn hurry(&mut self) {
        self.next = Instant::now();
    }
    /// Whether it is time to keep what is now.
    pub fn is_due(&self, now: Instant) -> bool {
        self.file.is_some() && now >= self.next
    }
    /// Keeps it, if anything is new. Another thread writes: a disk can take its time.
    pub fn keep(&mut self, now: Instant, s: &Saved) {
        self.next = now + EVERY;
        let Some(file) = &self.file else { return };
        if self.lies.as_ref() == Some(s) || self.writer.as_ref().is_some_and(|w| !w.is_finished()) {
            return;
        }
        let (file, new) = (file.clone(), s.clone());
        self.lies = Some(s.clone());
        self.writer = Some(std::thread::spawn(move || {
            if let Err(e) = write(&file, "new", &new, true) {
                eprintln!("app: can't keep where you are: {e}");
            }
        }));
    }
    /// The last time. The system has it when this returns, and a slow disk isn't waited for.
    pub fn end(&mut self, s: &Saved) {
        let Some(file) = &self.file else { return };
        if let Some(w) = self.writer.take() {
            let until = Instant::now() + PATIENCE;
            while !w.is_finished() && Instant::now() < until {
                std::thread::sleep(Duration::from_millis(2));
            }
        }
        if let Err(e) = write(file, "last", s, false) {
            eprintln!("app: can't keep where you are: {e}");
        }
    }
    /// For tests: its writer never ends.
    #[cfg(test)]
    pub fn hangs(&mut self) {
        self.writer = Some(std::thread::spawn(std::thread::park));
    }
}

/// Beside the old file first, so that there is always a whole one. `is_sure`: also after a power cut.
fn write(file: &Path, beside: &str, s: &Saved, is_sure: bool) -> std::io::Result<()> {
    if let Some(folder) = file.parent() {
        fs::create_dir_all(folder)?;
    }
    let new = file.with_extension(beside);
    let mut f = File::create(&new)?;
    f.write_all(&serde_json::to_vec_pretty(s)?)?;
    if is_sure {
        f.sync_all()?;
    }
    fs::rename(new, file)
}

#[cfg(test)]
mod tests {
    use super::*;
    use client::params::Params;

    fn stood() -> Saved {
        Saved {
            at: Some([-2.0, 3.0, 12.25, 45.5, -150.125, 0.278, -0.255]),
            walks: true,
            noclip: false,
            hero: "courier".into(),
            name: "Quiet Heron".into(),
            mouse: 1.5,
            music: 0.0,
            numbers: false,
            window: Some(Frame {
                at: [-1200.0, 40.0],
                size: [1280.0, 800.0],
            }),
            is_full: true,
            card: Some("large 2 again".into()),
            starting: None,
            died: 0,
        }
    }

    #[test]
    fn it_comes_back_as_it_was() {
        let folder = std::env::temp_dir().join(format!("wildshard-saved-{}", std::process::id()));
        let file = folder.join("saved.json");
        let (mut shelf, first) = Shelf::open(Some(file.clone()));
        assert_eq!(first, Saved::default());
        shelf.end(&stood());
        assert_eq!(Shelf::open(Some(file.clone())).1, stood());
        // Half a file, as after a power cut in a worse program, is no reason not to start.
        let whole = fs::read_to_string(&file).unwrap();
        fs::write(&file, &whole[..whole.len() / 2]).unwrap();
        assert_eq!(Shelf::open(Some(file)).1, Saved::default());
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn an_older_or_a_newer_file_says_what_it_can() {
        let s = Saved::read(r#"{"music": 7.0, "hero": "rook", "from the future": 1}"#);
        let hero = "rook".into();
        assert_eq!(
            s,
            Saved {
                music: 1.0,
                hero,
                ..Saved::default()
            }
        );
    }

    #[test]
    fn two_starts_that_die_make_the_next_one_smaller() {
        let mut s = Saved::default();
        let next = |s: &Saved| Saved::read(&serde_json::to_string(s).unwrap());
        for died in [None, None, Some("large".to_string())] {
            assert_eq!(s.before().died, died);
            let mut heard = Heard {
                pools: Some("large".into()),
                ..Heard::default()
            };
            assert!(s.heed_all(&mut heard, false));
            assert!(!s.heed_all(&mut heard, false));
            s = next(&s);
        }
        // Once the picture is there all is well, and what the engine says is kept.
        let mut heard = Heard {
            known: Some("middle 2".into()),
            ..Heard::default()
        };
        assert!(s.heed_all(&mut heard, true));
        let known = Some("middle 2".into());
        assert_eq!(next(&s).before(), Before { known, died: None });
    }

    #[test]
    fn the_engine_understands_where_one_was() {
        let all = format!("world=world{}", stood().options());
        let p = Params::parse(&all).unwrap();
        let there = [0.0, -2.0, 3.0, 12.25, 45.5, -150.125, 0.278, -0.255];
        assert_eq!((p.at, p.walk, p.noclip), (Some(there), true, false));
        assert_eq!(Saved::default().options(), "");
    }

    #[test]
    fn a_window_on_a_screen_that_is_gone_comes_back_on_another() {
        let laptop = [[0.0, 0.0], [1728.0, 1117.0]];
        let beside = [[-1920.0, 0.0], [1920.0, 1080.0]];
        let w = stood().window.unwrap();
        assert!(w.can_be_seen(&[laptop, beside]));
        assert!(!w.can_be_seen(&[laptop]));
        let tiny = Frame {
            at: [10.0, 10.0],
            size: [20.0, 5.0],
        };
        assert!(!tiny.can_be_seen(&[laptop]));
    }

    #[test]
    fn a_name_by_chance_has_two_words() {
        for _ in 0..20 {
            let name = some_name();
            assert_eq!(name.split(' ').count(), 2, "{name}");
            assert!(name.chars().all(|c| c.is_ascii_alphabetic() || c == ' '));
        }
    }
}
