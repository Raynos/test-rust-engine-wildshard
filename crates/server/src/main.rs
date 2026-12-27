//! Serves the built page and the shard files to this computer only.
//!
//! `server [--dir dist] [--data out] [--port 8200] [--mbps N] [--latency-ms N] [--alone yes] [--bot-key file]`
//!
//! It only listens on 127.0.0.1, uses nothing outside the standard library, and can slow
//! itself down to act like a phone connection. Those who have the page open see each other, unless it gets
//! `--alone yes`.
//!
//! `--pages`, `--page`, `--behind` and `--per-address` are for a machine of its own, where another program speaks
//! https in front of it: docs/people.md.

use std::fs::{File, OpenOptions};
use std::io::{Read, Write};
use std::net::{Ipv4Addr, TcpListener};
use std::os::unix::fs::OpenOptionsExt;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::Ordering;
use std::time::Duration;

use server::door::Door;
use server::live::{ENDS, LAST_WORDS, Live};
use server::throttle::Throttle;
use server::{Site, http};

const USAGE: &str = "\
Usage: server [options]
  --dir <folder>      the built page, served at /        (default: dist)
  --data <folder>     shard files, served at /data/      (default: out)
  --port <number>     0 picks a free one                 (default: 8200)
  --mbps <number>     limit the total speed, in megabits a second
  --latency-ms <ms>   wait this long before each answer
  --bot-key <file>    writes a new secret there; who sends it is a bot
  --alone <yes|no>    whoever opens the page sees nobody else  (default: no)
On a machine of its own, behind a program that speaks https (docs/people.md):
  --pages <list>      other pages that may come in, as https://<name>,https://<name>
  --page <yes|no>     hand out the page and the files too      (default: yes)
  --behind <yes|no>   the program in front says in X-Real-IP who asks, and each address is limited
                                                               (default: no)
  --per-address <n>   people at once from one address          (default: 32)";

/// Lines at once that still ask for something, each with a thread of its own.
const BUSY: usize = 1024;

struct Options {
    dir: PathBuf,
    data: PathBuf,
    port: u16,
    mbps: Option<f64>,
    latency_ms: u64,
    alone: bool,
    bot_key: Option<PathBuf>,
    door: Door,
}

fn options(args: impl Iterator<Item = String>) -> Result<Options, String> {
    let mut o = Options {
        dir: "dist".into(),
        data: "out".into(),
        port: 8200,
        mbps: None,
        latency_ms: 0,
        alone: false,
        bot_key: None,
        door: Door::default(),
    };
    let mut args = args;
    while let Some(name) = args.next() {
        if name == "--help" || name == "-h" {
            return Err(USAGE.into());
        }
        let value = args
            .next()
            .ok_or_else(|| format!("{name} needs a value\n{USAGE}"))?;
        let bad = |_| format!("{name} can't be {value}");
        let yes = || match value.as_str() {
            "yes" => Ok(true),
            "no" => Ok(false),
            _ => Err(bad(String::new())),
        };
        match name.as_str() {
            "--dir" => o.dir = value.into(),
            "--bot-key" => o.bot_key = Some(value.into()),
            "--data" => o.data = value.into(),
            "--port" => {
                o.port = value
                    .parse()
                    .map_err(|e: std::num::ParseIntError| bad(e.to_string()))?
            }
            "--mbps" => {
                let n: f64 = value
                    .parse()
                    .map_err(|e: std::num::ParseFloatError| bad(e.to_string()))?;
                if !(n > 0.0 && n.is_finite()) {
                    return Err(bad(String::new()));
                }
                o.mbps = Some(n);
            }
            "--latency-ms" => {
                o.latency_ms = value
                    .parse()
                    .map_err(|e: std::num::ParseIntError| bad(e.to_string()))?;
            }
            "--alone" => {
                o.alone = yes()?;
            }
            "--page" => o.door.hands_out = yes()?,
            "--behind" => o.door.behind = yes()?,
            "--pages" => o.door.pages = Door::read_pages(&value)?,
            "--per-address" => {
                let n = value.parse().ok().filter(|n| *n > 0);
                o.door.per_address = n.ok_or_else(|| bad(String::new()))?;
            }
            _ => return Err(format!("unknown option {name}\n{USAGE}")),
        }
    }
    if !o.door.hands_out && o.alone {
        return Err("--page no and --alone yes leave nothing to do".into());
    }
    Ok(o)
}

/// Sixteen new bytes by chance, in a file that only its owner can read.
fn new_key(file: &Path) -> std::io::Result<[u8; 16]> {
    let mut key = [0; 16];
    File::open("/dev/urandom")?.read_exact(&mut key)?;
    // One of an earlier start. Anything else that is there stays.
    if file.metadata().is_ok_and(|m| m.is_file() && m.len() == 16) {
        std::fs::remove_file(file)?;
    }
    let mut new = OpenOptions::new();
    new.write(true).create_new(true).mode(0o600);
    new.open(file)?.write_all(&key)?;
    Ok(key)
}

/// What a service manager and Ctrl-C send. The standard library has no word for them, but every program is linked with this.
const SIGNALS: [i32; 2] = [2, 15];
unsafe extern "C" {
    fn signal(which: i32, what: extern "C" fn(i32)) -> usize;
}
extern "C" fn ends(_: i32) {
    // Nothing else is allowed in here.
    ENDS.store(true, Ordering::Relaxed);
}

/// Told to end, the server first says so to everybody who is there.
fn say_goodbye() {
    for which in SIGNALS {
        // SAFETY: `ends` only stores into an atomic, which a signal may do at any moment.
        unsafe { signal(which, ends) };
    }
    std::thread::spawn(|| {
        while !ENDS.load(Ordering::Relaxed) {
            std::thread::sleep(Duration::from_millis(50));
        }
        std::thread::sleep(LAST_WORDS);
        std::process::exit(0);
    });
}

fn main() {
    let o = options(std::env::args().skip(1)).unwrap_or_else(|e| {
        eprintln!("{e}");
        std::process::exit(2);
    });
    let dir = o.dir.canonicalize();
    let dir = dir.or_else(|e| {
        if o.door.hands_out {
            Err(e)
        } else {
            Ok(PathBuf::new())
        }
    });
    let dir = dir.unwrap_or_else(|e| {
        eprintln!(
            "can't open {}: {e}. Run web/build.sh first.",
            o.dir.display()
        );
        std::process::exit(1);
    });
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, o.port)).unwrap_or_else(|e| {
        eprintln!("can't use port {}: {e}", o.port);
        std::process::exit(1);
    });
    if !o.alone {
        say_goodbye();
    }
    let port = listener.local_addr().map_or(o.port, |a| a.port());
    let throttle = Throttle::new(o.mbps, Duration::from_millis(o.latency_ms));
    match o.door.hands_out {
        true => println!("http://127.0.0.1:{port}/"),
        false => println!("ws://127.0.0.1:{port}{}", server::live::PATH),
    }
    if !o.door.pages.is_empty() {
        println!("also for {}", o.door.pages.join(" "));
    }
    if let Some(m) = o.mbps {
        println!("slowed to {m} megabits a second");
    }
    if o.latency_ms > 0 {
        println!("waiting {} ms before each answer", o.latency_ms);
    }
    let bot_key = o.bot_key.as_deref().map(|file| {
        new_key(file).unwrap_or_else(|e| {
            eprintln!("can't write {}: {e}", file.display());
            std::process::exit(1);
        })
    });
    // The data folder may appear later, so it isn't resolved here.
    let site = Arc::new(Site {
        dir,
        live: (!o.alone).then(|| Live::open(o.data.clone(), bot_key)),
        data: o.data,
        throttle,
        door: o.door,
    });
    let busy = Arc::new(());
    for stream in listener.incoming().flatten() {
        // Whoever is let in to the others isn't counted here any more.
        if Arc::strong_count(&busy) > BUSY {
            continue;
        }
        let (site, busy) = (site.clone(), busy.clone());
        std::thread::spawn(move || {
            http::serve(stream, &site);
            drop(busy);
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parse(args: &[&str]) -> Result<Options, String> {
        options(args.iter().map(|s| s.to_string()))
    }

    #[test]
    fn reads_options() {
        let o = parse(&["--port", "9", "--mbps", "20", "--latency-ms", "50"]).unwrap();
        assert_eq!((o.port, o.mbps, o.latency_ms), (9, Some(20.0), 50));
        assert!(parse(&["--mbps", "0"]).is_err());
        assert!(!o.alone && parse(&["--alone", "yes"]).unwrap().alone);
        assert!(parse(&["--port"]).is_err());
        assert!(parse(&["--host", "0.0.0.0"]).is_err());
        assert!(o.door.hands_out && !o.door.behind && o.door.pages.is_empty());
        let words = "--pages https://example.org --page no --behind yes --per-address 9";
        let o = parse(&words.split(' ').collect::<Vec<_>>()).unwrap();
        assert!(!o.door.hands_out && o.door.behind);
        assert_eq!((o.door.pages.len(), o.door.per_address), (1, 9));
        assert!(parse(&["--pages", "*"]).is_err());
        assert!(parse(&["--page", "no", "--alone", "yes"]).is_err());
    }
}
