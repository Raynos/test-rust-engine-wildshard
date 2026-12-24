//! Serves the built page and the shard files to this computer only.
//!
//! `server [--dir dist] [--data out] [--port 8200] [--mbps N] [--latency-ms N] [--alone yes] [--bot-key file]`
//!
//! It only listens on 127.0.0.1, uses nothing outside the standard library, and can slow
//! itself down to act like a phone connection. Those who have the page open see each other, unless it gets
//! `--alone yes`.

use std::fs::{File, OpenOptions};
use std::io::{Read, Write};
use std::net::{Ipv4Addr, TcpListener};
use std::os::unix::fs::OpenOptionsExt;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use server::live::Live;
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
  --alone <yes|no>    whoever opens the page sees nobody else  (default: no)";

struct Options {
    dir: PathBuf,
    data: PathBuf,
    port: u16,
    mbps: Option<f64>,
    latency_ms: u64,
    alone: bool,
    bot_key: Option<PathBuf>,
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
                o.alone = match value.as_str() {
                    "yes" => true,
                    "no" => false,
                    _ => return Err(bad(String::new())),
                }
            }
            _ => return Err(format!("unknown option {name}\n{USAGE}")),
        }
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

fn main() {
    let o = options(std::env::args().skip(1)).unwrap_or_else(|e| {
        eprintln!("{e}");
        std::process::exit(2);
    });
    let dir = o.dir.canonicalize().unwrap_or_else(|e| {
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
    let port = listener.local_addr().map_or(o.port, |a| a.port());
    let throttle = Throttle::new(o.mbps, Duration::from_millis(o.latency_ms));
    println!("http://127.0.0.1:{port}/");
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
    });
    for stream in listener.incoming().flatten() {
        let site = site.clone();
        std::thread::spawn(move || http::serve(stream, &site));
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
    }
}
