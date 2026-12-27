//! Tells the cook which commit it was built from, for the header of every file it writes, and for `store` which text makes
//! which kind of work: a file's own, and that of every other file that it names, and so on.

use std::collections::BTreeMap;
use std::hash::{Hash, Hasher};
use std::path::Path;
use std::process::Command;

fn git(args: &[&str]) -> Option<String> {
    let out = Command::new("git").args(args).output().ok()?;
    out.status.success().then(|| String::from_utf8_lossy(&out.stdout).trim().to_string())
}

/// All of a folder's Rust, one file behind the other.
fn all(dir: &str) -> String {
    let mut files: Vec<_> = std::fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.path()).collect();
    files.sort();
    let text = |p: &std::path::PathBuf| if p.is_dir() { all(&p.to_string_lossy()) } else { std::fs::read_to_string(p).unwrap_or_default() };
    files.iter().map(text).collect()
}

/// The modules of this crate that a text names behind `crate::`, also in braces. `half` is `format`'s.
fn named(text: &str) -> Vec<String> {
    let word = |s: &str| s.chars().take_while(|c| c.is_ascii_alphanumeric() || *c == '_').collect::<String>();
    let mut out = vec![];
    for rest in text.split("crate::").skip(1) {
        let Some(list) = rest.strip_prefix('{') else {
            out.push(word(rest));
            continue;
        };
        let (mut deep, mut fresh) = (1, true);
        for (i, c) in list.char_indices() {
            match c {
                '{' => deep += 1,
                '}' => deep -= 1,
                ',' if deep == 1 => fresh = true,
                c if deep == 1 && fresh && !c.is_whitespace() => {
                    out.push(word(&list[i..]));
                    fresh = false;
                }
                _ => {}
            }
            if deep == 0 {
                break;
            }
        }
    }
    out
}

/// A hash of the module and all it leads to.
fn code(module: &str, others: &BTreeMap<&str, String>) -> String {
    let (mut todo, mut done) = (vec![module.to_string()], BTreeMap::new());
    while let Some(m) = todo.pop() {
        if done.contains_key(&m) || m == "half" {
            continue;
        }
        // What isn't a module is something that `lib.rs` hands on: then all of it counts.
        let path = format!("src/{m}.rs");
        let text = if Path::new(&path).exists() { std::fs::read_to_string(&path).unwrap_or_default() } else { all("src") };
        todo.extend(named(&text));
        done.insert(m, text);
    }
    let mut h = std::hash::DefaultHasher::new();
    for (name, text) in &done {
        (name, text).hash(&mut h);
        for (other, all) in others {
            if text.contains(&format!("{other}::")) {
                (other, all).hash(&mut h);
            }
        }
    }
    format!("{:016x}", h.finish())
}

fn main() {
    // The log of HEAD grows with every commit.
    for path in ["build.rs", "src", "Cargo.toml", "../format/src", "../stream/src", "../../Cargo.lock", "../../.git/logs/HEAD"] {
        println!("cargo:rerun-if-changed={path}");
    }
    let commit = git(&["rev-parse", "--short=8", "HEAD"]).and_then(|s| u32::from_str_radix(s.get(..8)?, 16).ok());
    let changed = git(&["status", "--porcelain", "--", ".", "../format"]).is_none_or(|s| !s.is_empty());
    println!("cargo:rustc-env=COOK_COMMIT={}", commit.unwrap_or(0));
    println!("cargo:rustc-env=COOK_CHANGED={}", u32::from(changed));

    let others: BTreeMap<&str, String> = [("format", all("../format/src")), ("stream", all("../stream/src"))].into();
    for module in ["simplify", "light", "picture", "prove"] {
        println!("cargo:rustc-env=COOK_CODE_{}={}", module.to_uppercase(), code(module, &others));
    }
    // The libraries, the compiler and the kind of processor: any of them may round otherwise.
    let rustc = std::env::var("RUSTC").ok().and_then(|r| Command::new(r).arg("-vV").output().ok()).map(|o| o.stdout).unwrap_or_default();
    let mut h = std::hash::DefaultHasher::new();
    (std::fs::read_to_string("../../Cargo.lock").unwrap_or_default(), rustc, std::env::var("TARGET").ok(), std::env::var("OPT_LEVEL").ok()).hash(&mut h);
    println!("cargo:rustc-env=COOK_BUILT_WITH={:016x}", h.finish());
}
