//! Is everything of a zone's source in its cooked file? `whole [--here] <file.wshard>...`
//!
//! What has to be there stands in `zones/<zone>/whole.txt`: spaces and movers by name, named places, and
//! ways to walk. Exits with 1 if anything is missing or blocked, and with 2 if a file can't be read.
//! `--long` tells every fault, and searches much longer for a way before it calls one blocked. `--held` tells where a straight walk was
//! held up by something, though it got round it.
//!
//! `whole heights <file.wshard> <list>` helps to write such a list: it walks lines like
//! `walk <name> | x,y,z x,z x,z` and prints them with the heights that somebody stands at.

mod file;
mod walk;

use file::Zone;
use glam::Vec3;
use std::collections::BTreeMap;
use std::path::Path;
use std::process::{Command, ExitCode};
use std::sync::atomic::{AtomicUsize, Ordering};
use walk::Ground;

/// What `whole.txt` says.
#[derive(Default)]
struct List {
    /// Names, and how often each is there.
    spaces: BTreeMap<String, usize>,
    movers: BTreeMap<String, usize>,
    /// Name, a point on its floor, and its space.
    places: Vec<(String, Vec3, String)>,
    walks: Vec<(String, Vec<Vec3>)>,
}

fn point(s: &str) -> Result<Vec3, String> {
    let n: Vec<f32> = s.split(',').filter_map(|v| v.trim().parse().ok()).collect();
    match n[..] {
        [x, y, z] => Ok(Vec3::new(x, y, z)),
        _ => Err(format!("'{s}' isn't a point x,y,z")),
    }
}

impl List {
    fn read(text: &str) -> Result<Self, String> {
        let mut list = Self::default();
        for (i, line) in text.lines().enumerate().filter(|(_, l)| !l.trim().is_empty() && !l.starts_with('#'))
        {
            let bad = |why: &str| format!("whole.txt, line {}: {why}", i + 1);
            let (kind, rest) = line.split_once(' ').ok_or(bad("no name"))?;
            let parts: Vec<&str> = rest.split(" | ").map(str::trim).collect();
            match (kind, &parts[..]) {
                ("space", [name]) => *list.spaces.entry((*name).into()).or_default() += 1,
                ("mover", [name]) => *list.movers.entry((*name).into()).or_default() += 1,
                ("place", [name, at, space]) => {
                    list.places.push(((*name).into(), point(at).map_err(|e| bad(&e))?, (*space).into()));
                }
                ("walk", [name, points]) => {
                    let points: Result<Vec<_>, _> = points.split_whitespace().map(point).collect();
                    let points = points.map_err(|e| bad(&e))?;
                    if points.len() < 2 {
                        return Err(bad("a walk needs two points"));
                    }
                    list.walks.push(((*name).into(), points));
                }
                _ => return Err(bad("not a space, mover, place or walk")),
            }
        }
        Ok(list)
    }
}

/// A file of the repo as it was committed last, or as it lies there.
fn source(repo: &Path, name: &str, here: bool) -> Option<String> {
    if here { std::fs::read_to_string(repo.join(name)).ok() } else { source_at(repo, "HEAD", name) }
}

fn source_at(repo: &Path, commit: &str, name: &str) -> Option<String> {
    let out =
        Command::new("git").arg("-C").arg(repo).args(["show", &format!("{commit}:{name}")]).output().ok()?;
    out.status.success().then(|| String::from_utf8_lossy(&out.stdout).into_owned())
}

/// The commit whose files count for a zone that goes out in an older state: `tools/world/old-zones.json`, see
/// `tools/world/src/old.ts`. Most often none does.
fn marked(marks: &str, zone: &str) -> Result<Option<String>, String> {
    let bad = |why: &str| format!("tools/world/old-zones.json: {why}");
    let marks: serde_json::Value = serde_json::from_str(marks).map_err(|e| bad(&e.to_string()))?;
    let Some(mark) = marks.get(zone) else { return Ok(None) };
    if mark["until"].as_str().is_none_or(str::is_empty) {
        return Err(bad(&format!("{zone} has no \"until\"")));
    }
    let from = mark["from"].as_str().filter(|f| f.len() == 40);
    from.map(|f| Some(f.to_string())).ok_or(bad(&format!("{zone} has no \"from\"")))
}

/// As the fingerprint writes a name: each number in it is `#`.
fn plain(name: &str) -> String {
    let mut out = String::new();
    for c in name.chars() {
        match c {
            '0'..='9' if out.ends_with('#') => {}
            '0'..='9' => out.push('#'),
            _ => out.push(c),
        }
    }
    out
}

/// Has the list kept up with the source? The fingerprint is what the source's last accepted build held.
fn kept_up(list: &List, print: &str, faults: &mut Vec<String>) -> Result<(), String> {
    let print: serde_json::Value = serde_json::from_str(print).map_err(|e| format!("fingerprint: {e}"))?;
    let mut movers = BTreeMap::<String, usize>::new();
    for (name, n) in &list.movers {
        *movers.entry(plain(name)).or_default() += n;
    }
    for (kind, have) in [("light", &list.spaces), ("movers", &movers)] {
        for (name, row) in print[kind].as_object().into_iter().flatten() {
            let want = if kind == "movers" { row[0].as_f64().unwrap_or(1.0) as usize } else { 1 };
            let is = have.get(name).copied().unwrap_or(0);
            if is < want {
                let what = if kind == "movers" { "mover" } else { "space" };
                faults
                    .push(format!("{what} '{name}': {want} in the source, {is} in whole.txt: run names.ts"));
            }
        }
    }
    Ok(())
}

/// What is told of one zone, unless `--long` is given.
const SHOWN: usize = 12;

/// How to look, and what was seen.
#[derive(Default)]
struct Looks {
    here: bool,
    long: bool,
    held: bool,
    metres: f32,
}

/// All walks there and back, on several threads: what is wrong, where they were held up, and how far they went.
fn walk_all(file: &Zone, list: &List, long: bool) -> (Vec<String>, Vec<String>, f32) {
    let next = AtomicUsize::new(0);
    let asked = std::env::var("RAYON_NUM_THREADS").ok().and_then(|n| n.parse().ok());
    let threads = asked.unwrap_or(std::thread::available_parallelism().map_or(1, |n| n.get().min(8)));
    let work = || {
        let (mut ground, mut faults, mut held, mut metres) = (Ground::new(file), vec![], vec![], 0.0);
        if long {
            ground.looks = 150_000;
        }
        while let Some((name, points)) = list.walks.get(next.fetch_add(1, Ordering::Relaxed)) {
            let back: Vec<Vec3> = points.iter().rev().copied().collect();
            for (way, points) in [("there", points), ("back", &back)] {
                match ground.walk(points) {
                    Ok(far) => metres += far,
                    Err(why) => faults.push(format!("walk '{name}', {way}: {why}")),
                }
                held.extend(ground.held.drain(..).map(|at| format!("walk '{name}', {way}: held at {at:.2}")));
            }
        }
        (faults, held, metres)
    };
    let mut all = (vec![], vec![], 0.0);
    std::thread::scope(|s| {
        let running: Vec<_> = (0..threads).map(|_| s.spawn(work)).collect();
        for (faults, held, metres) in running.into_iter().flat_map(|t| t.join()) {
            all.0.extend(faults);
            all.1.extend(held);
            all.2 += metres;
        }
    });
    all.0.sort();
    all.1.sort();
    all
}

/// Before the names of a zone's plainer files, for phones and for low graphics on a computer: `LEAN` and `PHONE` in
/// crates/client/src/params.rs.
const PLAINER: [&str; 2] = ["lean_", "phone_"];

/// Which zone a file is of, by its name without the ending. The plainer file of a zone has to have all that the zone's list says, too.
fn zone_of<'a>(stem: &str, slugs: &'a [String]) -> Option<&'a String> {
    let stem = PLAINER.iter().find_map(|v| stem.strip_prefix(v)).unwrap_or(stem);
    // "all-nalati" is a Nalati too.
    slugs.iter().filter(|s| stem == **s || stem.ends_with(&format!("-{s}"))).max_by_key(|s| s.len())
}

fn look(repo: &Path, path: &str, slugs: &[String], how: &mut Looks) -> Result<Vec<String>, String> {
    let here = how.here;
    let stem = Path::new(path).file_stem().unwrap_or_default().to_string_lossy().into_owned();
    let zone = zone_of(&stem, slugs).ok_or(format!("no zone on main is called {stem}"))?;
    // What is wrong with the plainer file has to be told from what is wrong with the zone's own.
    let name = if PLAINER.iter().any(|v| stem.starts_with(v)) { &stem } else { zone };
    let old = source(repo, "tools/world/old-zones.json", here).map_or(Ok(None), |m| marked(&m, zone))?;
    let source = |name: &str| {
        let name = format!("zones/{zone}/{name}");
        old.as_ref().map_or_else(|| source(repo, &name, here), |commit| source_at(repo, commit, &name))
    };
    let text = source("whole.txt");
    let list = List::read(&text.ok_or(format!("zones/{zone}/whole.txt isn't there"))?)?;
    // (the zones that still have a travel version have their print under that name, until it goes)
    let print = ["fingerprint.json", "fingerprint.travel.json"];
    let print = print.iter().find_map(|name| source(name));
    let print =
        print.ok_or(format!("zones/{zone}/fingerprint.json isn't there: build the zone and commit it"))?;
    let file = Zone::open(path)?;
    let mut faults = vec![];
    kept_up(&list, &print, &mut faults)?;
    for (what, want, have) in [("space", &list.spaces, &file.spaces), ("mover", &list.movers, &file.movers)] {
        for (name, n) in want {
            let is = have.iter().filter(|h| **h == format::name_hash(name)).count();
            if is < *n {
                faults.push(format!("{what} '{name}': {is} of {n} in the file"));
            }
        }
    }
    let mut ground = Ground::new(&file);
    for (name, at, space) in &list.places {
        if file.space_at(*at) != format::name_hash(space) {
            faults.push(format!("place '{name}': {at} isn't in the space '{space}'"));
            continue;
        }
        match ground.stand(*at) {
            Some(feet) if (feet.y - at.y).abs() < 1.5 => {}
            Some(feet) => {
                faults.push(format!("place '{name}': no floor at {at}, the next is at {:.1}", feet.y))
            }
            None => faults.push(format!("place '{name}': no floor under {at}")),
        }
    }
    let (blocked, held, metres) = walk_all(&file, &list, how.long);
    faults.extend(blocked);
    how.metres += metres;
    if how.held {
        held.iter().for_each(|h| println!("  {name}: {h}"));
    }
    Ok(faults.into_iter().map(|f| format!("{name}: {f}")).collect())
}

/// Walks each line once and prints it with a height in every point.
fn heights(path: &str, list: &str) -> Result<(), String> {
    let file = Zone::open(path)?;
    let text = std::fs::read_to_string(list).map_err(|e| format!("{list}: {e}"))?;
    let mut ground = Ground::new(&file);
    for line in text.lines().filter_map(|l| l.strip_prefix("walk ")) {
        let (name, points) = line.split_once(" | ").ok_or(format!("no points in '{line}'"))?;
        let points: Result<Vec<Vec3>, String> = points
            .split_whitespace()
            .map(|p| match p.split_once(',') {
                Some((x, z)) if !z.contains(',') => point(&format!("{x},NaN,{z}")),
                _ => point(p),
            })
            .collect();
        match ground.heights(&points?) {
            Ok(at) => {
                let at: Vec<String> =
                    at.iter().map(|p| format!("{:.2},{:.2},{:.2}", p.x, p.y, p.z)).collect();
                println!("walk {name} | {}", at.join(" "));
            }
            Err(e) => println!("# {name}: {e}"),
        }
    }
    Ok(())
}

fn main() -> ExitCode {
    let mut files: Vec<String> = std::env::args().skip(1).collect();
    if files.len() == 3 && files[0] == "heights" {
        let done = heights(&files[1], &files[2]);
        return done.map_or_else(
            |e| {
                eprintln!("{e}");
                ExitCode::from(2)
            },
            |()| ExitCode::SUCCESS,
        );
    }
    let has = |flag: &str| files.iter().any(|a| a == flag);
    let mut how = Looks { here: has("--here"), long: has("--long"), held: has("--held"), metres: 0.0 };
    files.retain(|a| !a.starts_with("--"));
    let repo = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let repo = std::env::var_os("REPO").map_or(repo, Into::into);
    let slugs: Vec<String> = std::fs::read_dir(repo.join("zones"))
        .into_iter()
        .flatten()
        .flatten()
        .filter(|d| d.path().join("zone.ts").exists())
        .map(|d| d.file_name().to_string_lossy().into_owned())
        .collect();
    if files.is_empty() || slugs.is_empty() {
        eprintln!(
            "whole [--here] [--long] [--held] <file.wshard>...   (REPO=<the repo's folder> if it isn't this one)"
        );
        return ExitCode::from(2);
    }
    let mut code = 0;
    for f in &files {
        match look(&repo, f, &slugs, &mut how) {
            Ok(faults) => {
                let shown = if how.long { faults.len() } else { SHOWN };
                faults.iter().take(shown).for_each(|f| println!("MISSING {f}"));
                if faults.len() > shown {
                    println!("        and {} more: --long tells them all", faults.len() - shown);
                }
                code = code.max(u8::from(!faults.is_empty()));
            }
            Err(e) => {
                println!("UNREAD  {f}: {e}");
                code = 2;
            }
        }
    }
    if code == 0 {
        println!("whole: {} zones, {:.0} km walked", files.len(), how.metres / 1000.0);
    }
    ExitCode::from(code)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_marked_zone_is_compared_with_its_old_files() {
        let from = "0123456789".repeat(4);
        let mark = format!(
            r#"{{"a":{{"until":"1.1","from":"{from}"}},"b":{{"from":"{from}"}},"c":{{"until":"1.1"}}}}"#
        );
        assert_eq!(marked(&mark, "a"), Ok(Some(from)));
        assert_eq!((marked(&mark, "d"), marked("{}", "a")), (Ok(None), Ok(None)));
        assert!(marked(&mark, "b").unwrap_err().contains("until"));
        assert!(marked(&mark, "c").unwrap_err().contains("from"));
    }

    #[test]
    fn a_plainer_file_is_one_of_its_zone() {
        let slugs = ["dragon", "nine-dragon", "nalati"].map(String::from);
        let of = |stem: &str| zone_of(stem, &slugs).map(String::as_str);
        assert_eq!([of("nalati"), of("all-nalati"), of("lean_nalati")], [Some("nalati"); 3]);
        assert_eq!([of("lean_nine-dragon"), of("lean_all-nine-dragon")], [Some("nine-dragon"); 2]);
        assert_eq!([of("phone_nalati"), of("phone_nine-dragon")], [Some("nalati"), Some("nine-dragon")]);
        assert_eq!([of("lean_"), of("lean_steppe"), of("plain_nalati")], [None; 3]);
    }

    #[test]
    fn a_list_that_lags_behind_the_source_is_told() {
        let list = List::read("# a note\nspace outside\nmover camel 1\nmover camel 2\n").unwrap();
        let mut faults = vec![];
        kept_up(&list, r##"{"light":{"outside":[1]},"movers":{"camel #":[2]}}"##, &mut faults).unwrap();
        assert!(faults.is_empty(), "{faults:?}");
        kept_up(
            &list,
            r##"{"light":{"outside":[1],"undercroft":[0]},"movers":{"camel #":[3]}}"##,
            &mut faults,
        )
        .unwrap();
        assert_eq!(faults.len(), 2, "{faults:?}");
    }
    #[test]
    fn a_line_that_means_nothing_is_refused() {
        assert!(List::read("walk down | 1,2,3").is_err());
        assert!(List::read("place Hall | 1,2 | outside").is_err());
        assert!(List::read("hall Hall").is_err());
        assert_eq!(List::read("walk down | 1,2,3 4,5,6").unwrap().walks[0].1.len(), 2);
    }
}
