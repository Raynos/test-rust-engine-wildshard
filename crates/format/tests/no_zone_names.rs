//! Nothing in `crates/`, `web/` and `packages/` names a zone: not in a table, not in a file's name, not in a comment. What a
//! zone needs of its own it says in its TypeScript, so that a stranger's zone gets the same as ours. Tests may name zones,
//! and so may the guides in `packages/`, whose examples are ours.
//!
//! `no_zone_names.txt` lists the comments that may, each with its words: where a hero's or a mount's numbers come from. Code
//! never may, listed or not. A new name fails, and so does a line in the list that is no longer there.
//! `cargo test -p format --test no_zone_names -- --nocapture` shows the list as it would be now.

use std::collections::BTreeSet;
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

/// Does what stands at `at` in this line belong to a comment? Each line of a long one begins with a star.
fn is_comment(line: &str, at: usize) -> bool {
    let before = &line[..at];
    let slashes = before.match_indices("//").any(|(i, _)| !before[..i].ends_with(':'));
    slashes || before.contains("<!--") || before.rfind("/*").is_some_and(|i| !before[i..].contains("*/")) || ["* ", "# "].iter().any(|s| line.trim_start().starts_with(s))
}

/// Where a zone is named: `file: the whole line`, and whether that is code. A file's own name counts as code.
fn found(root: &Path) -> BTreeSet<(String, bool)> {
    let zones = zones(root);
    assert!(zones.len() > 1, "zones/ has no zones, so this test would find nothing");
    let mut all = BTreeSet::new();
    for part in ["crates", "web", "packages"] {
        walk(&root.join(part), &mut |path| {
            let file = path.strip_prefix(root).expect("inside").to_string_lossy().replace('\\', "/");
            let text = std::fs::read(path).ok().and_then(|b| String::from_utf8(b).ok()).unwrap_or_default();
            let text = without_tests(&text);
            if part == "packages" && file.ends_with(".md") {
                return;
            }
            for name in &zones {
                if !places(&file, name).is_empty() {
                    all.insert((format!("{file}: its own name"), true));
                }
                for at in places(&text, name) {
                    let start = text[..at].rfind('\n').map_or(0, |i| i + 1);
                    let line = text[start..].lines().next().unwrap_or_default();
                    all.insert((format!("{file}: {}", line.trim()), !is_comment(line, at - start)));
                }
            }
        });
    }
    all
}

#[test]
fn nothing_in_the_engine_names_a_zone() {
    let root = root();
    let list = std::fs::read_to_string(root.join(LIST)).expect(LIST);
    let allowed: BTreeSet<&str> = list.lines().filter(|l| !l.is_empty() && !l.starts_with('#')).collect();
    let now = found(&root);
    println!("The list as it would be now:");
    now.iter().filter(|l| !l.1).for_each(|(line, _)| println!("{line}"));

    let mut wrong = Vec::new();
    for (line, is_code) in &now {
        if *is_code {
            wrong.push(format!("{line}\n    names a zone in code. Let the zone say it in its zone.ts"));
        } else if !allowed.contains(&line[..]) {
            wrong.push(format!("{line}\n    names a zone, and isn't in {LIST}"));
        }
    }
    let gone = allowed.iter().filter(|l| !now.contains(&(l.to_string(), false)));
    wrong.extend(gone.map(|l| format!("{l}\n    isn't there any more. Take it out of {LIST}")));
    assert!(wrong.is_empty(), "\n{}\n", wrong.join("\n"));
}

#[test]
fn a_comment_is_told_from_code() {
    let is = |line: &str| is_comment(line, line.find("glowfen").unwrap());
    for line in ["// as in glowfen", "    a(); // glowfen", "/** glowfen */", " * glowfen", "<!-- glowfen -->", "# glowfen", "a(/* glowfen */);"] {
        assert!(is(line), "{line}");
    }
    // A real rule in place of a comment that is listed.
    for line in ["if zone == \"glowfen\" {", "x(\"glowfen\"); // odd", "/* odd */ x(\"glowfen\")", "fetch(\"https://glowfen\")", "*x = glowfen;", "#[path = \"glowfen\"]"] {
        assert!(!is(line), "{line}");
    }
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
