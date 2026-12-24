//! Engine 2 as a program of its own, without a browser.
//!
//! ```text
//! app [--data FOLDER]      without it, the world that lies in the .app
//!     [--query "world=world"] [--size 1280x800]
//!     [--saved FILE]       where it remembers place, window and settings; `none` for nowhere
//!     [--store FOLDER]     keep what was loaded there, as the browser's own store would
//!     [--people PORT]      see others through the server at this port of this computer; 0 is nobody
//!     [--volume 0.7]       of the music, up to 1; 0 is none
//!     [--play "STEPS"]     no window: does these steps, draws out of sight, and ends
//!     [--menu]             with --play: begins at the menu, and shows all that a player sees
//!     [--scale 2]          with --play: so many pixels make a point
//!     [--hidden]           with a window that nobody sees, for tests; also takes --play
//! ```
//!
//! `FOLDER` is what a page would have under `data/`: `world.wsworld` and its zones.

mod lands;
mod look;
mod map;
mod menu;
mod music;
mod people;
mod play;
mod saved;
mod screen;
mod ui;
mod window;

use std::path::PathBuf;

/// What the command line says.
pub struct Asked {
    data: PathBuf,
    store: Option<PathBuf>,
    query: String,
    size: [u32; 2],
    /// None: nothing is remembered.
    saved: Option<PathBuf>,
    play: Option<Vec<play::Step>>,
    hidden: bool,
    ghost: bool,
    menu: bool,
    scale: f64,
    people: Option<u16>,
    /// None: as it is remembered.
    volume: Option<f32>,
}

/// Where `crates/server` waits if nobody says otherwise. No other computer is ever asked.
const PEOPLE: u16 = 8200;

/// The world in the .app: this program is `Contents/MacOS/app`, and it lies in `Contents/Resources`.
fn own_world() -> Option<PathBuf> {
    let program = std::env::current_exe().ok()?.canonicalize().ok()?;
    let world = program.parent()?.parent()?.join("Resources/world");
    world.is_dir().then_some(world)
}

fn asked() -> Result<Asked, String> {
    let mut all = std::env::args().skip(1);
    let (mut data, mut store, mut play) = (None, None, None);
    let (mut query, mut size, mut hidden) = ("world=world".to_string(), [1280, 800], false);
    let (mut people, mut volume, mut saved, mut ghost) = (None, None, None, false);
    let (mut menu, mut scale) = (false, 1.0);
    while let Some(name) = all.next() {
        let mut value = || all.next().ok_or(format!("{name} needs a value"));
        match &name[..] {
            "--data" => data = Some(PathBuf::from(value()?)),
            "--saved" => saved = Some(PathBuf::from(value()?)),
            "--store" => store = Some(PathBuf::from(value()?)),
            "--query" => query = value()?,
            "--size" => {
                let v = value()?;
                let two = v.split_once('x').map(|(w, h)| (w.parse(), h.parse()));
                let Some((Ok(w @ 16..=8192), Ok(h @ 16..=8192))) = two else {
                    return Err(format!("{v} is no size, such as 1280x800"));
                };
                size = [w, h];
            }
            "--play" => play = Some(play::steps(&value()?)?),
            "--hidden" => hidden = true,
            "--ghost" => ghost = true,
            "--menu" => menu = true,
            "--scale" => {
                let v = value()?;
                let given = v.parse().ok().filter(|v| (0.5..=4.0).contains(v));
                scale = given.ok_or(format!("{v} is no scale from 0.5 to 4"))?;
            }
            "--people" => {
                let v = value()?;
                people = Some(v.parse::<u16>().map_err(|_| format!("{v} is no port"))?);
            }
            "--volume" => {
                let v = value()?;
                let given = v.parse().ok().filter(|v| (0.0..=1.0).contains(v));
                volume = Some(given.ok_or(format!("{v} is no volume from 0 to 1"))?);
            }
            // Finder gave older programs a number of their own.
            _ if name.starts_with("-psn_") => {}
            _ => return Err(format!("nobody knows {name}")),
        }
    }
    let data = data
        .or_else(own_world)
        .ok_or("say where the world is: --data FOLDER")?;
    if !data.is_dir() {
        return Err(format!("{} is no folder", data.display()));
    }
    // Tests neither see what a player keeps, nor write over it, nor meet anybody by chance.
    let is_test = hidden || ghost || play.is_some();
    let saved = match saved {
        Some(s) if s.as_os_str() == "none" => None,
        Some(s) => Some(s),
        None if is_test => None,
        None => saved::folder().map(|f| f.join("saved.json")),
    };
    let people = people.or((!is_test).then_some(PEOPLE)).filter(|p| *p != 0);
    Ok(Asked {
        data,
        saved,
        store,
        query,
        size,
        play,
        hidden,
        ghost,
        menu: menu || !is_test,
        scale,
        people,
        volume,
    })
}

fn main() {
    let done = asked().and_then(|a| {
        stand::use_folders(a.data.clone(), a.store.clone());
        if let Some(port) = a.people {
            people::use_port(port);
        }
        match (&a.play, a.hidden || a.ghost) {
            (Some(steps), false) => play::unseen(&a, steps),
            _ => window::open(a),
        }
    });
    if let Err(e) = done {
        eprintln!("app: {e}");
        std::process::exit(1);
    }
}
