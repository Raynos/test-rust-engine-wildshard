//! Engine 2 as a program of its own, without a browser.
//!
//! ```text
//! app --data FOLDER [--query "world=world"] [--size 1280x800]
//!     [--store FOLDER]     keep what was loaded there, as the browser's own store would
//!     [--play "STEPS"]     no window: does these steps, draws out of sight, and ends
//!     [--hidden]           with a window that nobody sees, for tests; also takes --play
//! ```
//!
//! `FOLDER` is what a page would have under `data/`: `world.wsworld` and its zones.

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
}

fn asked() -> Result<Asked, String> {
    let mut all = std::env::args().skip(1);
    let (mut data, mut store, mut play) = (None, None, None);
    let (mut query, mut size, mut hidden) = ("world=world".to_string(), [1280, 800], false);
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
    })
}

fn main() {
    let done = asked().and_then(|a| {
        stand::use_folders(a.data.clone(), a.store.clone());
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
