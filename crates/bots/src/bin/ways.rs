//! Works out the ways of all kinds of zones, for the bots of a page without a server: see `ways.rs`.
//!
//! `ways [--data out] [--world world] [--to out] [--stamps file]`
//!
//! Writes `<zone>.wsways` into `--to` for each zone file in `--data` that has something solid, and all of them together
//! into `<world>.ways`, which is the one that a page takes. `--stamps` is for zone
//! files that were cut: lines with a zone's name and the 64 hexadecimal digits of the whole file's `root_hash`.

use bots::data::{World, homes, texts, told};
use bots::finder::Finder;
use bots::ways::{Stamp, Ways, all};
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Instant;

/// Where `ZoneHead::root_hash` begins in the file: it is the last field.
const ROOT: usize = 224;

fn stamp(text: &str, name: &str) -> Option<[u8; 16]> {
    let of = |l: &str| Some(l.strip_prefix(name)?.strip_prefix(' ')?.trim().to_string());
    let digits = text.lines().find_map(of)?;
    let mut to = [0; 16];
    for (i, to) in to.iter_mut().enumerate() {
        *to = u8::from_str_radix(digits.get(2 * i..2 * i + 2)?, 16).ok()?;
    }
    Some(to)
}

fn run() -> Result<(), String> {
    let (mut data, mut name) = (PathBuf::from("out"), "world".to_string());
    let (mut to, mut stamps) = (None, None);
    let mut args = std::env::args().skip(1);
    while let Some(a) = args.next() {
        let value = args.next().ok_or_else(|| format!("{a} needs a value"))?;
        match a.as_str() {
            "--data" => data = value.into(),
            "--world" => name = value,
            "--to" => to = Some(PathBuf::from(value)),
            "--stamps" => {
                let text = std::fs::read_to_string(&value);
                stamps = Some(text.map_err(|e| format!("{value}: {e}"))?);
            }
            _ => return Err(format!("unknown option {a}")),
        }
    }
    let to = to.unwrap_or_else(|| data.clone());
    let texts = texts(&data, &name);
    let texts = [&*texts[0], &*texts[1], &*texts[2]];
    let mut zones = Vec::new();
    for (zone, cell) in homes(&data, &name)? {
        let Ok(file) = std::fs::read(data.join(format!("{zone}.wshard"))) else {
            println!("{zone}: no file here");
            continue;
        };
        let root = match &stamps {
            Some(text) => stamp(text, &zone),
            None => file.get(ROOT..ROOT + 16).and_then(|r| r.try_into().ok()),
        };
        let root = root.ok_or_else(|| format!("{zone}: no stamp"))?;
        drop(file);
        let began = Instant::now();
        let world = match World::open(&data, &name, cell, 0) {
            Ok(w) => Arc::new(w),
            Err(e) => {
                println!("{zone}: {e}");
                continue;
            }
        };
        let kind = world.kind(cell).ok_or("no such cell")?;
        let finder = Finder::new(world.clone(), 1.0);
        let stamp = Stamp(root, told(texts, &zone));
        let (ways, notes) = Ways::find(&world, &finder, kind, stamp);
        for n in &notes {
            println!("{zone}: {n}");
        }
        let bytes = ways.write();
        println!(
            "{zone}: {} places, {} ways ({} for riders), {} points, {} bytes, {:.0} s",
            ways.places.len(),
            ways.ways.len(),
            ways.ways.iter().filter(|w| w.rides).count(),
            ways.ways.iter().map(|w| w.points.len()).sum::<usize>(),
            bytes.len(),
            began.elapsed().as_secs_f64()
        );
        let file = to.join(format!("{zone}.wsways"));
        std::fs::write(&file, &bytes).map_err(|e| format!("{}: {e}", file.display()))?;
        zones.push((zone, bytes));
    }
    let (file, bytes) = (to.join(format!("{name}.ways")), all(&zones));
    println!("{}: {} bytes", file.display(), bytes.len());
    std::fs::write(&file, bytes).map_err(|e| format!("{}: {e}", file.display()))?;
    Ok(())
}

fn main() {
    if let Err(e) = run() {
        eprintln!("{e}");
        std::process::exit(1);
    }
}
