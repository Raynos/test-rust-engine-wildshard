//! Nothing in `crates/` and `web/` names a zone: not in a table, not in a file's name, not in a comment. What a zone
//! needs of its own it says in its TypeScript, so that a stranger's zone gets the same as ours. Tests may name zones.
//!
//! `no_zone_names.txt` lists what is still there from before, with how often. The list may only get shorter: a new name
//! fails, and so does a number that is too high, until somebody writes the lower one.
//! `cargo test -p format --test no_zone_names -- --nocapture` says where each one stands,
//! and shows the list as it would be now.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

const LIST: &str = "crates/format/tests/no_zone_names.txt";

fn root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../..").canonicalize().expect("the repository")
}

/// The words of each zone's name: `["pine", "hollow"]`. A zone is a folder with a `zone.ts` in it.
fn zones(root: &Path) -> Vec<Vec<String>> {
    let folders = std::fs::read_dir(root.join("zones")).expect("zones/").flatten();
    let named = folders.filter(|f| f.path().join("zone.ts").is_file());
    let words = |f: std::fs::DirEntry| f.file_name().to_string_lossy().split('-').map(str::to_lowercase).collect();
    let mut all: Vec<Vec<String>> = named.map(words).collect();
    all.sort();
    all
}

/// What stands between two words of a name: nothing, `-`, `_`, `.`, or a gap, which may go on in the next line of a
/// comment. Returns its length, and whether it is a gap.
fn between(text: &str) -> (usize, bool) {
    if text.starts_with(['-', '_', '.']) {
        return (1, false);
    }
    let gap = text.len() - text.trim_start_matches(|c: char| c.is_whitespace() || "/!*#".contains(c)).len();
    (gap, gap > 0)
}

/// Where a name stands in a text, in any spelling: `pine-hollow`, `PINE_HOLLOW`, `PineHollow`, `Pine Hollow`. With a gap
/// between its words they have capitals, or "the sun and sky reach it" would be one.
fn places(text: &str, name: &[String]) -> Vec<usize> {
    // Keeps every byte where it is.
    let low = text.to_ascii_lowercase();
    let ends = |from: usize| {
        let mut at = from + name[0].len();
        for word in &name[1..] {
            let (long, is_gap) = between(&low[at..]);
            at += long;
            let is_small = text[at..].starts_with(|c: char| c.is_ascii_lowercase());
            if !low[at..].starts_with(&word[..]) || is_gap && is_small {
                return false;
            }
        }
        true
    };
    low.match_indices(&name[0][..]).map(|(at, _)| at).filter(|at| ends(*at)).collect()
}

/// The same text without its modules of tests, which stay as empty lines.
fn without_tests(text: &str) -> String {
    let (mut out, mut ends, mut is_marked) = (String::new(), None::<String>, false);
    for line in text.lines() {
        let bare = line.trim_start();
        if let Some(end) = &ends {
            if line == end {
                ends = None;
            }
        } else if is_marked && bare.contains("mod ") && bare.ends_with('{') {
            ends = Some(format!("{}}}", &line[..line.len() - bare.len()]));
        } else {
            out += line;
        }
        is_marked = bare == "#[cfg(test)]";
        out.push('\n');
    }
    out
}

fn is_test(name: &str) -> bool {
    name == "tests" || name == "test" || name.ends_with("_test.rs") || name.contains(".test.")
}

fn walk(folder: &Path, take: &mut impl FnMut(&Path)) {
    let mut all: Vec<PathBuf> = std::fs::read_dir(folder).expect("a folder").flatten().map(|f| f.path()).collect();
    all.sort();
    for path in all {
        let name = path.file_name().unwrap_or_default().to_string_lossy().into_owned();
        // What is built, and what the tools of a computer leave.
        let is_ours = !name.starts_with('.') && !name.starts_with("target") && name != "node_modules" && name != "dist";
        if !is_ours || is_test(&name) {
            continue;
        }
        if path.is_dir() { walk(&path, take) } else { take(&path) }
    }
}

/// How often each file has a zone's name, its own name counted too, and a line for each place.
fn found(root: &Path) -> (BTreeMap<String, usize>, Vec<String>) {
    let zones = zones(root);
    assert!(zones.len() > 1, "zones/ has no zones, so this test would find nothing");
    let (mut all, mut lines) = (BTreeMap::new(), Vec::new());
    for part in ["crates", "web"] {
        walk(&root.join(part), &mut |path| {
            let file = path.strip_prefix(root).expect("inside").to_string_lossy().replace('\\', "/");
            let text = std::fs::read(path).ok().and_then(|b| String::from_utf8(b).ok()).unwrap_or_default();
            let text = without_tests(&text);
            for name in &zones {
                for _ in places(&file, name) {
                    *all.entry(file.clone()).or_default() += 1;
                    lines.push(format!("{file}: its own name"));
                }
                for at in places(&text, name) {
                    *all.entry(file.clone()).or_default() += 1;
                    let line = text[..at].matches('\n').count() + 1;
                    lines.push(format!("{file}:{line}: {}", name.join("-")));
                }
            }
        });
    }
    (all, lines)
}

#[test]
fn nothing_in_the_engine_names_a_zone() {
    let root = root();
    let list = std::fs::read_to_string(root.join(LIST)).expect(LIST);
    let entry = |line: &str| {
        let (many, file) = line.split_once(' ')?;
        Some((file.trim().to_string(), many.parse::<usize>().ok()?))
    };
    let listed = list.lines().filter(|l| !l.is_empty() && !l.starts_with('#'));
    let allowed: BTreeMap<String, usize> = listed.map(|l| entry(l).unwrap_or_else(|| panic!("{LIST}: {l}"))).collect();
    let (now, lines) = found(&root);
    println!("\n{}", lines.join("\n"));
    println!("The list as it would be now, {} names in {} files:", now.values().sum::<usize>(), now.len());
    now.iter().for_each(|(file, many)| println!("  {many} {file}"));

    let mut wrong = Vec::new();
    for (file, many) in &now {
        let may = allowed.get(file).copied().unwrap_or(0);
        if *many > may {
            wrong.push(format!("{file} names a zone {many} times, and {may} are listed. Let the zone say it in its zone.ts"));
            wrong.extend(lines.iter().filter(|l| l.starts_with(&format!("{file}:"))).map(|l| format!("    {l}")));
        }
    }
    for (file, may) in &allowed {
        let many = now.get(file).copied().unwrap_or(0);
        if many < *may {
            wrong.push(format!("{file}: {many} are left of {may}. Write that into {LIST}, so that none comes back"));
        }
    }
    assert!(wrong.is_empty(), "\n{}\n", wrong.join("\n"));
}

#[test]
fn a_name_is_found_in_every_spelling() {
    let name = ["pine", "hollow"].map(String::from);
    let many = |text: &str| places(text, &name).len();
    for text in ["pine-hollow", "PINE_HOLLOW", "PineHollow", "Pine Hollow's", "all-pine-hollow.travel", "pine.hollow", "Pine\n    /// Hollow"] {
        assert_eq!(many(text), 1, "{text}");
    }
    for text in ["a pine hollow with age", "pine", "Pine and Hollow", "hollow pine", "é pine é"] {
        assert_eq!(many(text), 0, "{text}");
    }
    assert_eq!(many("pine-hollow and Pine Hollow"), 2);
}

#[test]
fn only_modules_of_tests_are_left_out() {
    let text = "a\n#[cfg(test)]\nmod tests {\n    b\n    }\n}\nc\n#[cfg(test)]\nfn d() {}\n";
    assert_eq!(without_tests(text), "a\n#[cfg(test)]\n\n\n\n\nc\n#[cfg(test)]\nfn d() {}\n");
    assert!(is_test("zone_sea_test.rs") && is_test("tests") && !is_test("latest.rs"));
}
