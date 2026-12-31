//! `cook <in.wspack> <out.wshard>`, `cook check <file.wshard>` for the crack proof, and
//! `cook world <layout.json> <out.wsworld>`. `cook border <file.wshard>` is the first part of
//! that proof alone: every step by itself, and where the zone's edges are open. `cook pieces <in.wspack>` lists the props that
//! a zone holds many times over without saying that they are copies.
//! `cook <in.wspack> <out.wshard> rounded` keeps places only as fine as they can be seen, for the new form.
//! `cook <in.wspack> <out.wshard> near=x,z,60` makes a trial file of what lies within 60 m of a place, for a quick look.
//! `cook <in.wspack> <out.wshard> outside` is for a pack from somebody one doesn't know: it is refused if it asks for more memory than any
//! zone needs, or lies in a neighbour's cell. See `room`.
//! `cook holes <in.wspack>...` reads packs before they are cooked: whether the zone's own shape is shut at the line where the
//! road ring begins. It ends with 1 if one has a hole, and with 3 if none has but one can't be judged.
//! `cook compare <old.wshard> <new.wshard>` sets their sizes and costs side by side. It refuses files that were cooked with other
//! switches, unless one adds `anyway`.
//! `cook renew <in.wshard> <out.wshard>` writes a finished file in the new form and compares the two.
//! `cook back <zone file> <out.wshard>` writes the shard that a loader makes from the new form; `cook check-back` compares
//! it with the one the zone came from, and `cook check-made` runs the crack proof on it.
//! `cook life <in.lifein> <out.wslife>` writes what lives in a zone, from the chunks that `wshard life` makes, and refuses
//! what a page couldn't draw. `cook people <file.wslife> [file.wsvoice]` looks at finished ones that come from
//! outside. It ends with 0 if they may come, with 1 and a line for each fault if not, and with 2 if a file can't be read.
//! `cook borrow <plain file> <rich file> <list> <out>` puts boxes that the rich file draws as copies into the plain one of the
//! same zone: how the phones' city got its railings. `kind=0.6` behind it lets such a box go at that share of its distance.
//! `cook holds <plain file> <rich file> <list> <out>` makes those boxes and other barriers solid that the plain file draws and that
//! are solid in the rich one.
//! `cook floor <floor> <file before> <file after> <out>` gives such a file the floor of the one that it was made from.
//! `cook repack <in.wshard> <out.wshard>` packs a finished file's pages as this cook would,
//! without cooking it again; with `alone` behind it, each page and tile by itself.

use std::process::ExitCode;

/// A file can't be read or written, or a disk is full: that says nothing about what is in it. So it ends with 2, where 1 means that
/// something is refused, and whoever sent that in would be blamed.
fn stops(path: &str, e: std::io::Error) -> ! {
    eprintln!("cook: {path}: {e}");
    cook::store::close();
    std::process::exit(2)
}

/// Written beside and moved, so that a watcher never sees half a file.
fn write(path: &str, bytes: &[u8]) -> Result<(), String> {
    let part = format!("{path}.part");
    std::fs::write(&part, bytes).unwrap_or_else(|e| stops(&part, e));
    std::fs::rename(&part, path).unwrap_or_else(|e| stops(path, e));
    Ok(())
}

/// What the zone says of itself: the `.traits` beside its file.
fn traits_of(zone: &str) -> Result<String, String> {
    let path = std::path::Path::new(zone).with_extension("traits");
    std::fs::read_to_string(&path).map_err(|e| format!("{}: {e}. `wshard traits` writes it", path.display()))
}

/// `pieces`, or `pieces=<file>` with a line for each piece, and `sooner=<file>` alike: its middle and its longest side, and after that what one likes.
fn pieces(how: &[String]) -> Result<Option<Vec<[f32; 4]>>, String> {
    let Some(h) = how.iter().find(|h| *h == "pieces" || h.starts_with("pieces=")) else { return Ok(None) };
    let Some(path) = h.strip_prefix("pieces=") else { return Ok(Some(vec![])) };
    named(path).map(Some)
}
fn named(path: &str) -> Result<Vec<[f32; 4]>, String> {
    let said = std::fs::read_to_string(path).map_err(|e| format!("{path}: {e}"))?;
    let lines = said.lines().map(str::trim).filter(|l| !l.is_empty() && !l.starts_with('#'));
    let list = lines.map(|l| {
        let n: Vec<f32> = l.split_whitespace().take(4).filter_map(|w| w.parse().ok()).filter(|v: &f32| v.is_finite()).collect();
        <[f32; 4]>::try_from(n).map_err(|_| format!("{path}: no x, y, z and metres in {l:?}"))
    });
    list.collect()
}

/// The list of boxes for `borrow` and `holds`.
fn boxes(path: &str) -> Result<Vec<cook::borrow::Wanted>, String> {
    let list = std::fs::read_to_string(path).map_err(|e| format!("{path}: {e}"))?;
    cook::borrow::read_list(&list).map_err(|e| format!("{path}: {e}"))
}

fn run(args: &[String]) -> Result<(), String> {
    let read = |p: &str| -> Result<Vec<u8>, String> { Ok(std::fs::read(p).unwrap_or_else(|e| stops(p, e))) };
    match args {
        // Does all of a pack find a place in its zone? Before a cook that takes an hour.
        [cmd, path, how @ ..] if cmd == "places" && how.len() < 2 && how.iter().all(|h| h.starts_with("lists=")) => {
            cook::places(&read(path)?, &cook::Options { progress: true, lists: lists(how)?, ..Default::default() })?;
            println!("{path}: everything has a place");
            Ok(())
        }
        // Can the zone's own shape be brought down to its last one? The first thing to ask of a new pack.
        [cmd, path] if cmd == "far" => {
            cook::far(&read(path)?, &cook::Options { progress: true, ..Default::default() })?;
            println!("{path}: its last shape has room");
            Ok(())
        }
        [cmd, path] if cmd == "check" => {
            let file = read(path)?;
            println!("{}", cook::cooked_by(&file)?);
            cook::near::refuse_file(&file, "No release takes it: cook the zone without `near`.")?;
            // The proof runs whatever the streamer says, so that both are known.
            let fits = cook::streamable(&file);
            let needs = cook::needs::needs(&format::Shard::parse(&file).map_err(|e| e.to_string())?)?;
            let over = cook::needs::over(&needs);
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
        [cmd, input, output] if cmd == "life" => {
            let (file, said) = cook::life::life(&read(input)?)?;
            println!("{said}");
            write(output, &file)
        }
        [cmd, input, output] if cmd == "lite" => {
            let made = cook::lite::lite(&read(input)?)?;
            println!("{}", made.said);
            write(output, &made.file)
        }
        [cmd, life, lite, same] if cmd == "lite" && same == "same" => cook::lite::belongs(&read(life)?, &read(lite)?),
        [cmd, life, folder, output, calls @ ..] if cmd == "voice" => {
            let one = |name: &str| std::fs::read(std::path::Path::new(folder).join(format!("{name}.opus"))).ok();
            let (file, said) = cook::voice::voice(&read(life)?, calls, one)?;
            println!("{said}");
            write(output, &file)
        }
        [cmd, path] if cmd == "border" => {
            println!("{}", cook::prove::Prover::new(&read(path)?)?.run(0, 1)?);
            Ok(())
        }
        [cmd, old, new, more @ ..] if cmd == "compare" && more.iter().all(|m| m == "anyway") => {
            print!("{}", cook::compare::compare(&read(old)?, &read(new)?, !more.is_empty())?);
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
        // colour of steps 0 to 2, `--frozen`: finished light from afar, `--places`: places of copies in whole
        // steps, see `renew::Form`.
        [cmd, input, output, more @ ..] if cmd == "renew" && more.iter().filter(|m| !m.starts_with("--")).count() < 2 => {
            let old = read(input)?;
            // The page takes the new form only, so a trial may be written in it, if one says so.
            if !more.iter().any(|m| m == "--trial") {
                cook::near::refuse_file(&old, "No release takes it: cook the zone without `near`, or add --trial to look at it.")?;
            }
            let form = cook::renew::Form { near_first: more.iter().any(|m| m == "--near-first"), frozen: more.iter().any(|m| m == "--frozen"), linked: more.iter().any(|m| m == "--linked"), places: more.iter().any(|m| m == "--places"), ..Default::default() };
            let (sources, table) = match more.iter().find(|m| !m.starts_with("--")) {
                Some(pack) => {
                    let pack = read(pack)?;
                    let table = cook::foliage::Table::of(&cook::wspack::Pack::read(&pack)?)?;
                    (Some(cook::texture::sources_of(&pack)?), (!table.is_empty()).then_some(table))
                }
                None => (None, None),
            };
            let (new, report) = cook::renew::renew_leaves(&old, form, sources.as_deref(), table.as_ref())?;
            let shard = format::Shard::parse(&old).map_err(|e| e.to_string())?;
            for (l, n) in format::limits::LIMITS.iter().zip(cook::needs::needs(&shard)?) {
                println!("  needs {n:>8} {}", l.name);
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
        // The picture of its floors, for the low graphics: `cook::floor`. From the pack, for the zone file that was cooked from it.
        [cmd, input, zone, output] if cmd == "floor" => {
            let made = cook::floor::floor(&read(input)?, &read(zone)?, &cook::floor::underfoot(&traits_of(zone)?));
            match made.map_err(|e| format!("{input} for {zone}: {e}"))? {
                Some(file) => write(output, &file),
                None => Err(format!("{input}: no material of it is a floor. The zone says which shaders its ground wears: zone.underfoot('...')")),
            }
        }
        // The floor of a file, for the one that `borrow` or `holds` made from it: `floor FLOOR BEFORE AFTER OUT`, see `cook::floor::still`.
        [cmd, floor, before, after, output] if cmd == "floor" => write(output, &cook::floor::still(&read(floor)?, &read(before)?, &read(after)?)?),
        // How the grounds of all zones look from close by, for the low graphics: `cook::grain`. `grain OUT PACK ZONE PACK ZONE ...`
        [cmd, output, zones @ ..] if cmd == "grain" && !zones.is_empty() && zones.len() % 2 == 0 => {
            let zones: Result<Vec<_>, _> = zones.chunks(2).map(|z| Ok::<_, String>((read(&z[0])?, read(&z[1])?, traits_of(&z[1])?))).collect();
            write(output, &cook::grain::grain(&zones?)?)
        }
        // A plainer file for phones without the texture tiles that low graphics never read: `unread IN OUT LIST`, the list by `tables unread IN`.
        [cmd, input, output, list] if cmd == "unread" => {
            let list = std::fs::read_to_string(list).map_err(|e| format!("{list}: {e}"))?;
            let tiles: Result<Vec<usize>, _> = list.lines().map(str::parse).collect();
            let (new, said) = cook::renew::without_tiles(&read(input)?, &tiles.map_err(|e| format!("the list: {e}"))?)?;
            println!("{said}");
            write(output, &new)
        }
        // A plainer file with boxes that a richer one draws as copies: `borrow PLAIN RICH LIST OUT [KIND=SHARE...]`, see `cook::borrow`.
        [cmd, input, richer, list, output, nearer @ ..] if cmd == "borrow" => {
            let nearer = nearer.iter().map(|n| {
                let (kind, share) = n.split_once('=')?;
                let share = share.parse().ok().filter(|s| *s > 0.0 && *s <= 1.0)?;
                Some(cook::borrow::Nearer { kind: kind.into(), share })
            });
            let nearer = nearer.collect::<Option<Vec<_>>>().ok_or("usage: cook borrow <plain file> <rich file> <list> <out> [kind=share of its distances...]")?;
            let (new, said) = cook::borrow::put(&read(input)?, &read(richer)?, &boxes(list)?, &nearer)?;
            println!("{said}");
            write(output, &new)
        }
        // Railings and barriers that a plainer file draws hold people where they do in a richer one: `holds PLAIN RICH LIST OUT`, see
        // `cook::holds`. The list is that of `borrow`.
        [cmd, input, richer, list, output] if cmd == "holds" => {
            let (new, said) = cook::holds::put(&read(input)?, &read(richer)?, &boxes(list)?)?;
            println!("{said}");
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
            layout.for_the_page().map_err(|e| format!("{input}: {e}"))?;
            let folder = std::path::Path::new(input).with_file_name("");
            let files = layout.shards.iter().map(|s| read(&folder.join(s).to_string_lossy()));
            let world = cook::cook_world(&layout, &files.collect::<Result<Vec<_>, _>>()?)?;
            write(output, &world.file)?;
            println!("{}", world.report);
            Ok(())
        }
        [input, output, how @ ..] if how.iter().all(|h| h == "rounded" || h == "shut" || h == "outside" || h == "cliffs" || h == "ring" || h.starts_with("bodies=") || h == "pieces" || h.starts_with("pieces=") || h.starts_with("piece=") || h.starts_with("sooner=") || h.starts_with("near=") || h.starts_with("shut=") || h.starts_with("held=") || h.starts_with("light=") || h.starts_with("lists=") || h.starts_with("merged=") || h.starts_with("calm=") || h == "single" || h == "posts" || h == "spare" || h == "alone" || h.starts_with("far-grid=")) => {
            let light = how.iter().find_map(|h| h.strip_prefix("light=")).map(read).transpose()?.map(std::sync::Arc::new);
            let pack = read(input)?;
            // Before anything else reads them: `shut` looks at the pack's border even before the cook begins.
            if how.iter().any(|h| h == "outside") {
                cook::room::may_cook(&pack)?;
                cook::shader::may_stand(&cook::wspack::Pack::read(&pack)?)?;
                light.iter().try_for_each(|l| cook::room::may_cook(l).map_err(|e| format!("light=: {e}")))?;
            }
            let mut options = cook::Options { progress: true, rounded: how.iter().any(|h| h == "rounded"), light, lists: lists(how)?, merged: merged(how)?, cliffs: how.iter().any(|h| h == "cliffs"), ring: how.iter().any(|h| h == "ring"), pieces: pieces(how)?, single: how.iter().any(|h| h == "single"), posts: how.iter().any(|h| h == "posts"), spare: how.iter().any(|h| h == "spare"), alone: how.iter().any(|h| h == "alone"), ..Default::default() };
            if let Some(path) = how.iter().find_map(|h| h.strip_prefix("bodies=")) {
                options.bodies = named(path)?;
            }
            if let Some(path) = how.iter().find_map(|h| h.strip_prefix("sooner=")) {
                options.sooner = named(path)?;
            }
            // `piece=6`: how finely the kept ones stay, see `Options::piece`.
            if let Some(n) = how.iter().find_map(|h| h.strip_prefix("piece=")) {
                options.piece = n.parse().ok().filter(|v| (1.0..=100.0).contains(v)).ok_or(format!("piece={n}: a number from 1 to 100"))?;
            }
            // `far-grid=8`: what stands in from afar has its places on a grid of 1/256 m, see `Options::far_grid`.
            if let Some(n) = how.iter().find_map(|h| h.strip_prefix("far-grid=")) {
                options.far_grid = n.parse().ok().filter(|n| (6..=cook::mesh::FINEST).contains(n)).ok_or(format!("far-grid={n}: 6 to 13, for steps of 1/64 to 1/8192 m"))?;
            }
            // `near=x,z,60`: a quick look at what lies round that place, see `near`. The borders of so little don't matter.
            options.near = how.iter().find_map(|h| h.strip_prefix("near=")).map(cook::near::Near::read).transpose()?;
            // `calm=<name>:<metres>[:<below>]`, any number of them: shapes that keep their long edges, see `cook::Calm`.
            options.calm = how.iter().filter_map(|h| h.strip_prefix("calm=")).map(cook::Calm::read).collect::<Result<_, _>>()?;
            // `held=<file>`: the open borders that an earlier cook named, one a line as it said them, held from the start.
            if let Some(h) = how.iter().find_map(|h| h.strip_prefix("held=")) {
                options.open = cook::rim::named(&String::from_utf8_lossy(&read(h)?))?;
            }
            // `shut`: cooks again where a border opens, with the outline held there. As many cooks more as that takes.
            // `shut=<file>`: that file is what this cook made of the pack before, so the first one is done.
            let (file, report) = match how.iter().find(|h| h.starts_with("shut") && options.near.is_none()) {
                Some(h) => cook::rim::cook_shut(&pack, &options, h.strip_prefix("shut=").map(read).transpose()?)?,
                None => cook::cook(&pack, &options).map(|c| (c.file, c.report.text))?,
            };
            write(output, &file)?;
            println!("{report}");
            Ok(())
        }
        _ => Err("usage: cook <in.wspack> <out.wshard> [rounded] [shut or shut=<the file it made before>] [held=<open borders>] [near=x,z,metres for a trial] [ring: holds the inner corners of the road ring in the zone's last shape, for land that doesn't reach it] [pieces or pieces=<a file with x y z and metres a line>: loose pieces of 8 m and more stay in the last ordinary step as far as there is room, those of the file first, then the longest] [bodies=<a file like it>: these keep their outline from all sides there, by a plain body if need be, or nothing is cooked] [sooner=<a file like it>: these stay in the steps before that, seen from 500 m on] [lists=0.75,0.15: how wide lists of copies are, and what an addition may cost, in a zone of more than 1,500 shapes that leave] [merged=60000,20000: with how few triangles together copies join the zone's shape, far off and at once] [calm=<how names of shapes begin>:<metres>[:<below this height>], shapes whose edges are cut from there on and not from 3 m] [cliffs: a cliff on the line where the road ring begins closes it in the zone's last shape, for zones with mountains] [single: one step for what leaves and fits a page, for a zone of thousands of small things] [posts: a roof's posts stay as long as the roof, up to 2 km] [spare: each cluster keeps a place for points free, where `renew` says that one gets other lamps] [alone: small things that leave never share a shape] [far-grid=8: what stands in from afar is stored in steps of 1/256 m] [outside: for a pack from somebody one doesn't know] | cook far <in.wspack> | cook check <file.wshard> | cook border <file.wshard> | cook holes <in.wspack>... \
                  | cook compare <old.wshard> <new.wshard> [anyway] \
                  | cook world <layout.json> <out.wsworld> | cook pieces <in.wspack> \
                  | cook repack <in.wshard> <out.wshard> [alone] | cook renew <in.wshard> <out.wshard> [its pack, for smaller pictures] [--near-first] \
                  | cook back <in.wshard, new form> <out.wshard> [the old shard] [--frozen] | cook check-back <old shard> <in.wshard, new form> <what back wrote> | cook check-screen <old shard> <what back wrote> \
                  | cook check-made <what back wrote> \
                  | cook relink <in.wshard, new form> <out.wshard> | cook thin <file.wshard> [places] | cook levels <file.wshard> <out> [model] \
                  | cook light <in.wspack> <its shard> [one face in how many [x y z metres]] \
                  | cook size <in.wspack> [its shard] | cook size <in.wshard>".into()),
    }
}

/// `lists=0.5,0.2`, or what is usual: see `cook::Options::lists`.
fn lists(how: &[String]) -> Result<[f64; 2], String> {
    let Some(said) = how.iter().find_map(|h| h.strip_prefix("lists=")) else { return Ok(cook::Options::default().lists) };
    let two: Vec<f64> = said.split(',').map_while(|n| n.parse().ok()).filter(|n| (0.0..=1000.0).contains(n)).collect();
    <[f64; 2]>::try_from(two).map_err(|_| format!("lists={said}: two numbers from 0 to 1000 are expected"))
}

/// `merged=6000,2000`, or what is usual: see `cook::Options::merged`.
fn merged(how: &[String]) -> Result<[usize; 2], String> {
    let Some(said) = how.iter().find_map(|h| h.strip_prefix("merged=")) else { return Ok(cook::Options::default().merged) };
    let two: Vec<usize> = said.split(',').map_while(|n| n.parse().ok()).collect();
    <[usize; 2]>::try_from(two).map_err(|_| format!("merged={said}: two numbers of triangles are expected"))
}

/// Whether they may come: 0, or 1 with a line for each fault. 2: a file can't be read, which says nothing about them.
fn people(paths: &[String]) -> ExitCode {
    let mut files = Vec::new();
    for p in paths {
        match std::fs::read(p) {
            Ok(file) => files.push(file),
            Err(e) => {
                eprintln!("{p}: {e}");
                return ExitCode::from(2);
            }
        }
    }
    let [life, voice @ ..] = &files[..] else { return ExitCode::from(2) };
    let looked = cook::outside::people(life, voice.first().map(|v| &v[..]));
    looked.dear.iter().for_each(|w| println!("WARNING: {}: {w}", paths[0]));
    for (path, faults) in paths.iter().zip(&looked.faults) {
        faults.iter().for_each(|f| eprintln!("{path}: {f}"));
    }
    if !looked.may_come() {
        return ExitCode::FAILURE;
    }
    println!("{}: {}", paths[0], looked.is);
    ExitCode::SUCCESS
}

/// Reads every pack. The worst verdict counts.
fn holes(paths: &[String]) -> Result<ExitCode, String> {
    use cook::holes::Verdict;
    let mut worst = 0;
    for p in paths {
        let told = std::fs::read(p).map_err(|e| e.to_string()).and_then(|b| cook::holes::read(&b)).map_err(|e| format!("{p}: {e}"))?;
        println!("{}", told.text());
        worst = match told.verdict() {
            Verdict::Hole => 1,
            Verdict::NotJudged if worst != 1 => 3,
            _ => worst,
        };
    }
    Ok(ExitCode::from(worst))
}

fn main() -> ExitCode {
    cook::set_threads();
    let args: Vec<String> = std::env::args().skip(1).collect();
    if let [cmd, paths @ ..] = &args[..]
        && cmd == "holes"
        && !paths.is_empty()
    {
        return holes(paths).unwrap_or_else(|e| {
            eprintln!("cook: {e}");
            ExitCode::FAILURE
        });
    }
    if let [cmd, paths @ ..] = &args[..]
        && cmd == "people"
    {
        if (1..=2).contains(&paths.len()) {
            return people(paths);
        }
        eprintln!("usage: cook people <file.wslife> [file.wsvoice]");
        return ExitCode::from(2);
    }
    let done = run(&args);
    cook::store::close();
    match done {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("cook: {e}");
            // Asked for in a wrong way: nothing was looked at.
            if e.starts_with("usage: ") { ExitCode::from(2) } else { ExitCode::FAILURE }
        }
    }
}
