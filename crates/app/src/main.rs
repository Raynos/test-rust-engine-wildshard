//! Engine 2 as a program of its own, without a browser.
//!
//! ```text
//! app --data FOLDER [--query "world=world"] [--size 1280x800]
//!     [--store FOLDER]     keep what was loaded there, as the browser's own store would
//!     [--people PORT]      see others through the server at this port of this computer
//!     [--volume 0.7]       of the music, up to 1; 0 is none
//!     [--play "STEPS"]     no window: does these steps, draws out of sight, and ends
//!     [--hidden]           with a window that nobody sees, for tests; also takes --play
//! ```
//!
//! `FOLDER` is what a page would have under `data/`: `world.wsworld` and its zones.

mod music;
mod people;
mod play;
mod window;

use std::path::PathBuf;

/// What the command line says.
pub struct Asked {
    data: PathBuf,
    store: Option<PathBuf>,
    query: String,
    size: [u32; 2],
    play: Option<Vec<play::Step>>,
    hidden: bool,
    people: Option<u16>,
    volume: f32,
}

fn asked() -> Result<Asked, String> {
    let mut all = std::env::args().skip(1);
    let (mut data, mut store, mut play) = (None, None, None);
    let (mut query, mut size, mut hidden) = ("world=world".to_string(), [1280, 800], false);
    let (mut people, mut volume) = (None, music::VOLUME);
    while let Some(name) = all.next() {
        let mut value = || all.next().ok_or(format!("{name} needs a value"));
        match &name[..] {
            "--data" => data = Some(PathBuf::from(value()?)),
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
            "--people" => {
                let v = value()?;
                people = Some(v.parse().map_err(|_| format!("{v} is no port"))?);
            }
            "--volume" => {
                let v = value()?;
                let given = v.parse().ok().filter(|v| (0.0..=1.0).contains(v));
                volume = given.ok_or(format!("{v} is no volume from 0 to 1"))?;
            }
            _ => return Err(format!("nobody knows {name}")),
        }
    }
    let data = data.ok_or("say where the world is: --data FOLDER")?;
    if !data.is_dir() {
        return Err(format!("{} is no folder", data.display()));
    }
    Ok(Asked {
        data,
        store,
        query,
        size,
        play,
        hidden,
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
        match (&a.play, a.hidden) {
            (Some(steps), false) => play::unseen(&a, steps),
            _ => window::open(a),
        }
    });
    if let Err(e) = done {
        eprintln!("app: {e}");
        std::process::exit(1);
    }
}
