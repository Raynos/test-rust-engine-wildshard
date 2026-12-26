//! `cook <in.wspack> <out.wshard>`, `cook check <file.wshard>` for the crack proof, and
//! `cook world <layout.json> <out.wsworld>`. `cook border <file.wshard>` is the first part of
//! that proof alone: every step by itself, and where the zone's edges are open. `cook pieces <in.wspack>` lists the props that
//! a zone holds many times over without saying that they are copies.
//! `cook <in.wspack> <out.wshard> rounded` keeps places only as fine as they can be seen, for the new form.
//! `cook compare <old.wshard> <new.wshard>` sets their sizes and costs side by side, and warns if they weren't cooked alike.
//! `cook renew <in.wshard> <out.wshard>` writes a finished file in the new form and compares the two.
//! `cook back <zone file> <out.wshard>` writes the shard that a loader makes from the new form; `cook check-back` compares
//! it with the one the zone came from, and `cook check-made` runs the crack proof on it.
//! `cook check-moved <zone file>` is the crack proof for points that shaders move, by waves and wind.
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
        // Every step of every model, or of one, as plain numbers: see `cook::levels`.
        [cmd, path, to, more @ ..] if cmd == "levels" && more.len() < 2 => {
            let only = more.first().map(|m| m.parse().map_err(|_| "a model's number")).transpose()?;
            let (levels, copies) = cook::levels::read(&read(path)?)?;
            write(to, &cook::levels::plain(&levels, &copies, only))
        }
        // Posts, ropes, roots at every step against the finest shapes.
        [cmd, path, more @ ..] if cmd == "thin" && more.len() < 2 => {
            let places = more.first().map_or(Ok(4), |n| n.parse().map_err(|_| "a number of places"))?;
            print!("{}", cook::thin::told(&cook::thin::count(&read(path)?)?, places));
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
        // With its pack beside it the texture tiles are packed anew, with loss. `--near-first`: without the baked
        // colour of steps 0 to 2, `--frozen`: finished light from afar, see `renew::Form`.
        [cmd, input, output, more @ ..] if cmd == "renew" && more.iter().filter(|m| !m.starts_with("--")).count() < 2 => {
            let old = read(input)?;
            let form = cook::renew::Form { near_first: more.iter().any(|m| m == "--near-first"), frozen: more.iter().any(|m| m == "--frozen"), linked: more.iter().any(|m| m == "--linked"), ..Default::default() };
            let sources = match more.iter().find(|m| !m.starts_with("--")) {
                Some(pack) => Some(cook::texture::sources_of(&read(pack)?)?),
                None => None,
            };
            let (new, report) = cook::renew::renew_as(&old, form, sources.as_deref())?;
            let shard = format::Shard::parse(&old).map_err(|e| e.to_string())?;
            for (name, n) in cook::needs::NAMES.iter().zip(cook::needs::needs(&shard)?) {
                println!("  needs {n:>8} {name}");
            }
            println!("{report}{}", cook::renew::same_from(&old, &new, form, sources.as_deref())?);
            write(output, &new)
        }
        // A finished zone file with the better coder for shapes, everything else as it is stored.
        // Copies whose shader hides them near by say so: `shown OLD NEW pine_bough=3`, the shader and the number of the value with the metres.
        [cmd, input, output, hides @ ..] if cmd == "shown" && !hides.is_empty() => {
            let hides = hides.iter().map(|h| h.split_once('=').and_then(|(n, v)| Some((n.to_owned(), v.parse().ok().filter(|v| *v < 32)?))).ok_or_else(|| format!("'{h}' isn't SHADER=NUMBER")));
            let (new, said) = cook::renew::shown_from(&read(input)?, &hides.collect::<Result<Vec<_>, _>>()?)?;
            let known = |f: &[u8]| format::hash16(f).iter().map(|b| format!("{b:02x}")).collect::<String>();
            println!("{said}\nhash16, as its .shade has it: before {}, now {}", known(&read(input)?), known(&new));
            write(output, &new)
        }
        [cmd, input, output] if cmd == "relink" => write(output, &cook::renew::relink(&read(input)?)?),
        // For files that are there already. The zone file says how fine its steps are.
        [cmd, old, zone, made] if cmd == "check-back" => {
            print!("{}{}", cook::back::same_pages(&read(old)?, &read(made)?)?, cook::back::steps(&read(zone)?)?);
            Ok(())
        }
        // How far its stored look is off on the screen, and whether clusters part where they meet.
        [cmd, old, made] if cmd == "check-screen" => {
            print!("{}", cook::sheen::screens(&read(old)?, &read(made)?)?);
            Ok(())
        }
        // The crack proof for what `back` wrote.
        [cmd, path] if cmd == "check-made" => {
            println!("{}", cook::prove::Prover::of_made(&read(path)?)?.run(200, 1)?);
            Ok(())
        }
        // The crack proof for what shaders move, on the zone file itself.
        [cmd, path] if cmd == "check-moved" => {
            println!("{}", cook::moved::whole(&read(path)?)?);
            Ok(())
        }
        // The widest gap of each material at each of some seconds that a page is open: `cook check-moved ZONE 60,1800`.
        [cmd, path, seconds] if cmd == "check-moved" => {
            let file = read(path)?;
            for t in seconds.split(',') {
                let t: f32 = t.parse().map_err(|_| format!("{t} isn't a number of seconds"))?;
                for m in cook::moved::torn_at(&file, &[(t, 1.0)])?.iter().filter(|m| m.torn > 0) {
                    println!("{t} s  {}: {} of {} torn, half by more than {:.3} mm, the widest {:.3} mm at {:.2?}", m.name, m.torn, m.shared, m.middle * 1e3, m.widest * 1e3, m.at);
                }
            }
            Ok(())
        }
        // The shard that a zone file stands for, as the loader makes its pages. Compared with the one it came from.
        // `--frozen`: it was made with finished light, which never is rounding alone.
        [cmd, input, output, more @ ..] if cmd == "back" && more.iter().filter(|m| *m != "--frozen").count() < 2 => {
            let light = more.iter().any(|m| m == "--frozen");
            let shard = cook::back::back(&read(input)?)?;
            if let Some(old) = more.iter().find(|m| *m != "--frozen") {
                let old = read(old)?;
                print!("{}", if light { cook::back::same_but_light(&old, &shard)? } else { cook::back::same_pages(&old, &shard)? });
                print!("{}", cook::back::steps(&read(input)?)?);
                print!("Before: {}", cook::back::ends_meet(&old)?);
            }
            print!("{}", cook::back::ends_meet(&shard)?);
            write(output, &shard)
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
        [input, output, how @ ..] if how.iter().all(|h| h == "rounded" || h == "shut" || h.starts_with("shut=") || h.starts_with("held=") || h.starts_with("light=")) => {
            let light = how.iter().find_map(|h| h.strip_prefix("light=")).map(read).transpose()?.map(std::sync::Arc::new);
            let mut options = cook::Options { progress: true, rounded: how.iter().any(|h| h == "rounded"), light, ..Default::default() };
            // `held=<file>`: the open borders that an earlier cook named, one a line as it said them, held from the start.
            if let Some(h) = how.iter().find_map(|h| h.strip_prefix("held=")) {
                options.open = cook::rim::named(&String::from_utf8_lossy(&read(h)?))?;
            }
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
        _ => Err("usage: cook <in.wspack> <out.wshard> [rounded] [shut or shut=<the file it made before>] [held=<open borders>] | cook check <file.wshard> | cook border <file.wshard> \
                  | cook compare <old.wshard> <new.wshard> \
                  | cook world <layout.json> <out.wsworld> | cook pieces <in.wspack> \
                  | cook repack <in.wshard> <out.wshard> [alone] | cook renew <in.wshard> <out.wshard> [its pack, for smaller pictures] [--near-first] \
                  | cook back <in.wshard, new form> <out.wshard> [the old shard] [--frozen] | cook check-back <old shard> <in.wshard, new form> <what back wrote> | cook check-screen <old shard> <what back wrote> \
                  | cook check-made <what back wrote> | cook check-moved <in.wshard, new form> [seconds,seconds] \
                  | cook relink <in.wshard, new form> <out.wshard> | cook thin <file.wshard> [places] | cook levels <file.wshard> <out> [model] \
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
