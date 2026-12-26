//! `cook <in.wspack> <out.wshard>`, `cook check <file.wshard>` for the crack proof, and
//! `cook world <layout.json> <out.wsworld>`. `cook border <file.wshard>` is the first part of
//! that proof alone: every step by itself, and where the zone's edges are open. `cook pieces <in.wspack>` lists the props that
//! a zone holds many times over without saying that they are copies.
//! `cook <in.wspack> <out.wshard> rounded` keeps places only as fine as they can be seen, for the new form.
//! `cook compare <old.wshard> <new.wshard>` sets their sizes and costs side by side, and warns if they weren't cooked alike.
//! `cook renew <in.wshard> <out.wshard>` writes a finished file in the new form and compares the two.
//! `cook repack <in.wshard> <out.wshard>` packs a finished file's pages as this cook would,
//! without cooking it again; with `alone` behind it, each page and tile by itself.

use std::process::ExitCode;

/// Written beside and moved, so that a watcher never sees half a file.
fn write(path: &str, bytes: &[u8]) -> Result<(), String> {
    let part = format!("{path}.part");
    std::fs::write(&part, bytes).map_err(|e| format!("{part}: {e}"))?;
    std::fs::rename(&part, path).map_err(|e| format!("{path}: {e}"))
}

fn run(args: &[String]) -> Result<(), String> {
    let read = |p: &str| std::fs::read(p).map_err(|e| format!("{p}: {e}"));
    match args {
        [cmd, path] if cmd == "check" => {
            let file = read(path)?;
            println!("{}", cook::cooked_by(&file)?);
            // The proof runs whatever the streamer says, so that both are known.
            let fits = cook::streamable(&file);
            let needs = cook::needs::needs(&format::Shard::parse(&file).map_err(|e| e.to_string())?)?;
            let over = [cook::tables::over_share(&file)?, cook::needs::over(&needs)].concat();
            for w in fits.iter().flatten().chain(&over) {
                println!("WARNING: {w}");
            }
            // What it costs the page. A heavy zone may pass: lighter ones can make up for it.
            match stream::sim::page::against_limits(&file) {
                Ok((lines, fits)) => {
                    // The first line is the verdict.
                    for (i, l) in lines.iter().enumerate() {
                        println!("{}{l}", if i == 0 && !fits { "WARNING: " } else { "  " });
                    }
                }
                Err(e) => println!("WARNING: what it costs the page isn't known: {e}"),
            }
            let proof = cook::prove::Prover::new(&file).and_then(|mut p| p.run(200, 1));
            if let (Err(e), Err(_)) = (&fits, &proof) {
                println!("{e}");
            }
            println!("{}", proof?);
            fits.map(|_| ())
        }
        [cmd, path] if cmd == "border" => {
            println!("{}", cook::prove::Prover::new(&read(path)?)?.run(0, 1)?);
            Ok(())
        }
        [cmd, old, new] if cmd == "compare" => {
            print!("{}", cook::compare::compare(&read(old)?, &read(new)?)?);
            Ok(())
        }
        [cmd, path] if cmd == "pieces" => {
            println!("{}", cook::pieces(&read(path)?)?);
            Ok(())
        }
        [cmd, input, output, how @ ..] if cmd == "repack" && (how.is_empty() || how == ["alone"]) => {
            let old = read(input)?;
            let new = if how.is_empty() { cook::repack(&old)? } else { cook::repack_alone(&old)? };
            write(output, &new)?;
            println!("{input}: {} bytes, {output}: {} bytes", old.len(), new.len());
            Ok(())
        }
        [cmd, input, output, pack @ ..] if cmd == "renew" && pack.len() < 2 => {
            let old = read(input)?;
            let sources = match pack {
                [pack] => Some(cook::texture::sources_of(&read(pack)?)?),
                _ => None,
            };
            let (new, report) = cook::renew::renew_from(&old, sources.as_deref())?;
            let shard = format::Shard::parse(&old).map_err(|e| e.to_string())?;
            for (name, n) in cook::needs::NAMES.iter().zip(cook::needs::needs(&shard)?) {
                println!("  needs {n:>8} {name}");
            }
            println!("{report}{}", cook::renew::same_from(&old, &new, sources.as_deref())?);
            write(output, &new)
        }
        [cmd, input, more @ ..] if cmd == "size" && more.len() < 2 => {
            // A pack alone is cooked first. With its finished shard beside it that isn't needed.
            let first = read(input)?;
            let pack = cook::wspack::Pack::read(&first).ok();
            let file = match more {
                [shard] => read(shard)?,
                [] if pack.is_some() => {
                    let options = cook::Options { rounded: true, ..Default::default() };
                    cook::cook(&first, &options)?.file
                }
                _ => first.clone(),
            };
            print!("{input}: {}", cook::size::size(&file, pack.as_ref())?);
            Ok(())
        }
        [cmd, input, shard, more @ ..] if cmd == "light" && matches!(more.len(), 0 | 1 | 5) => {
            let n: Vec<f32> = more.iter().map(|a| a.parse().map_err(|_| format!("{a} is no number"))).collect::<Result<_, _>>()?;
            let near = n.get(1..5).map(|p| (glam::Vec3::new(p[0], p[1], p[2]), p[3]));
            let pack = cook::wspack::Pack::read(&read(input)?)?;
            print!("{}", cook::lit::report(&pack, &read(shard)?, n.first().map_or(1, |n| n.max(1.0) as usize), near)?);
            Ok(())
        }
        [cmd, input, output] if cmd == "world" => {
            let layout: cook::Layout =
                serde_json::from_slice(&read(input)?).map_err(|e| format!("{input}: {e}"))?;
            let folder = std::path::Path::new(input).with_file_name("");
            let files = layout.shards.iter().map(|s| read(&folder.join(s).to_string_lossy()));
            let world = cook::cook_world(&layout, &files.collect::<Result<Vec<_>, _>>()?)?;
            write(output, &world.file)?;
            println!("{}", world.report);
            Ok(())
        }
        [input, output, how @ ..] if how.iter().all(|h| h == "rounded" || h == "shut" || h.starts_with("shut=") || h.starts_with("light=")) => {
            let light = how.iter().find_map(|h| h.strip_prefix("light=")).map(read).transpose()?.map(std::sync::Arc::new);
            let options = cook::Options { progress: true, rounded: how.iter().any(|h| h == "rounded"), light, ..Default::default() };
            let pack = read(input)?;
            // `shut`: cooks again where a border opens, with the outline held there. As many cooks more as that takes.
            // `shut=<file>`: that file is what this cook made of the pack before, so the first one is done.
            let (file, report) = match how.iter().find(|h| h.starts_with("shut")) {
                Some(h) => cook::rim::cook_shut(&pack, &options, h.strip_prefix("shut=").map(read).transpose()?)?,
                None => cook::cook(&pack, &options).map(|c| (c.file, c.report.text))?,
            };
            write(output, &file)?;
            println!("{report}");
            Ok(())
        }
        _ => Err("usage: cook <in.wspack> <out.wshard> [rounded] [shut or shut=<the file it made before>] | cook check <file.wshard> | cook border <file.wshard> \
                  | cook compare <old.wshard> <new.wshard> \
                  | cook world <layout.json> <out.wsworld> | cook pieces <in.wspack> \
                  | cook repack <in.wshard> <out.wshard> [alone] | cook renew <in.wshard> <out.wshard> [its pack, for smaller pictures] \
                  | cook light <in.wspack> <its shard> [one face in how many [x y z metres]] \
                  | cook size <in.wspack> [its shard] | cook size <in.wshard>".into()),
    }
}

fn main() -> ExitCode {
    cook::set_threads();
    let args: Vec<String> = std::env::args().skip(1).collect();
    match run(&args) {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("cook: {e}");
            ExitCode::FAILURE
        }
    }
}
