//! Engine 2 as a program of its own, without a browser.
//!
//! ```text
//! app [--data FOLDER]      without it, the world that lies in the .app
//!     [--query "world=world"] [--size 1280x800]
//!     [--saved FILE]       where it remembers place, window and settings; `none` for nowhere
//!     [--store FOLDER]     keep what was loaded there, as the browser's own store would
//!     [--people WHERE]     see others through the server at this port of this computer, or at `wss://<name>/live`; 0 is
//!                          nobody. Without it the one that it was built for (PEOPLE_SERVER), or port 8200
//!     [--volume 0.7]       of the music, up to 1; 0 is none
//!     [--play "STEPS"]     no window: does these steps, draws out of sight, and ends
//!     [--menu]             with --play: begins at the menu, and shows all that a player sees
//!     [--scale 2]          with --play: so many pixels make a point
//!     [--seen]             with --play: in a real window on the screen, only with the word of whoever sits there.
//!                          It takes neither keys nor mouse, and plays no music
//!     [--hidden]           with a window that nobody sees, for tests; also takes --play
//!                          WILDSHARD_FOLDER names the folder for what is remembered, instead of the player's own
//! app --update FROM        gets the files of a newer world, from a folder or an address, and ends
//! app --list FOLDER        writes the list of a world's files into its folder, and ends
//! ```
//!
//! `FOLDER` is what a page would have under `data/`: `world.wsworld` and its zones.

mod far;
mod lands;
mod look;
mod losses;
mod map;
mod menu;
mod music;
mod people;
mod play;
mod quit;
mod saved;
mod screen;
#[cfg(test)]
mod talk;
mod temp;
mod ui;
mod village;
mod window;
mod world;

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
    seen: bool,
    menu: bool,
    scale: f64,
    /// Pictures in a second without a window.
    rate: u32,
    people: Option<people::Server>,
    /// None: as it is remembered.
    volume: Option<f32>,
}

/// Where `crates/server` waits if nobody says otherwise. No other computer is asked unless the app was built for one.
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
    let mut seen = false;
    let (mut menu, mut scale, mut rate) = (false, 1.0, 60);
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
            "--seen" => seen = true,
            "--menu" => menu = true,
            "--scale" => {
                let v = value()?;
                let given = v.parse().ok().filter(|v| (0.5..=4.0).contains(v));
                scale = given.ok_or(format!("{v} is no scale from 0.5 to 4"))?;
            }
            "--rate" => {
                let v = value()?;
                let given = v.parse().ok().filter(|v| (10..=240).contains(v));
                rate = given.ok_or(format!("{v} is no rate from 10 to 240"))?;
            }
            "--people" => {
                let v = value()?;
                let here = v.parse().ok().map(people::Server::Here);
                let far = || {
                    v.starts_with("wss://")
                        .then(|| people::Server::Far(v.clone()))
                };
                people = Some(
                    here.or_else(far)
                        .ok_or(format!("{v} is no port and no wss://"))?,
                );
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
    if seen && (play.is_none() || hidden || ghost) {
        return Err("--seen goes with --play alone".into());
    }
    // Tests neither see what a player keeps, nor write over it, nor meet anybody by chance.
    let is_test = hidden || ghost || play.is_some();
    let saved = match saved {
        Some(s) if s.as_os_str() == "none" => None,
        Some(s) => Some(s),
        None if is_test => None,
        None => saved::folder().map(|f| f.join("saved.json")),
    };
    let usual = || people::Server::built_in().unwrap_or(people::Server::Here(PEOPLE));
    let people = people.or_else(|| (!is_test).then(usual));
    let people = people.filter(|p| *p != people::Server::Here(0));
    Ok(Asked {
        data,
        saved,
        store,
        query,
        size,
        play,
        hidden,
        ghost,
        seen,
        menu: menu || !is_test,
        scale,
        rate,
        people,
        volume,
    })
}

/// Where newer files of the world lie, beside those in the .app.
fn beside() -> Option<PathBuf> {
    saved::folder().map(|f| f.join("world"))
}
/// What isn't playing: the command's name, and its value.
fn errand(name: &str, value: &str) -> Result<(), String> {
    if name == "--list" {
        let made = std::time::UNIX_EPOCH.elapsed();
        return world::write_list(value.as_ref(), made.map_or(0, |d| d.as_secs()));
    }
    let own = own_world().ok_or("only an .app has a world to update")?;
    let beside = beside().ok_or("there is no home folder")?;
    let (files, bytes) = world::update(&own, &beside, value)?;
    println!("{files} files came, {:.1} MB", bytes as f64 / 1e6);
    Ok(())
}

fn main() {
    let said: Vec<String> = std::env::args().skip(1).collect();
    if let [name, value] = &said[..]
        && ["--list", "--update"].contains(&&name[..])
    {
        if let Err(e) = errand(name, value) {
            eprintln!("app: {e}");
            std::process::exit(1);
        }
        return;
    }
    let done = asked().and_then(|a| {
        stand::use_folders(a.data.clone(), a.store.clone());
        // Only for the world of the .app: a folder that somebody names is what they get.
        if let (Some(own), Some(beside)) = (own_world().filter(|o| *o == a.data), beside()) {
            stand::use_instead(world::newer(&own, &beside));
        }
        if let Some(at) = a.people.clone() {
            people::use_server(at);
        }
        village::use_it();
        match (&a.play, a.hidden || a.ghost || a.seen) {
            (Some(steps), false) => play::unseen(&a, steps),
            _ => window::open(a),
        }
    });
    if let Err(e) = done {
        eprintln!("app: {e}");
        std::process::exit(1);
    }
}
