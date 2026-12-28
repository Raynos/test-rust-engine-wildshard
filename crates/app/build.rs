//! Puts the pictures of the zones into the program: `menu/` in each zone's folder, under the names that the page asks for
//! (`web/zones.sh`). And whom the zones thank, for the credits.

use std::fmt::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

fn main() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let zones = root.join("zones");
    println!("cargo::rerun-if-changed=build.rs");
    println!("cargo::rerun-if-changed={}", zones.display());
    let to = std::env::var("OUT_DIR").expect("cargo says where");
    let to = Path::new(&to);
    let old = old_pictures(&root, to);
    let mut all = Vec::new();
    let mut thanks = Vec::new();
    for folder in std::fs::read_dir(&zones).expect("the zones' folder") {
        let folder = folder.expect("a zone's folder").path();
        // It stands in no cell of the world, so nothing of it goes in.
        if folder.join("not-in-the-world.txt").exists() {
            continue;
        }
        // A zone that isn't called as its folder is says so in it: `sayCalled` of packages/sdk/src/run.ts.
        let called = std::fs::read_to_string(folder.join(".slug"));
        let zone = match &called {
            Ok(name) => name.trim(),
            Err(_) => folder.file_name().and_then(|n| n.to_str()).unwrap_or_default(),
        };
        if let Ok(text) = std::fs::read_to_string(folder.join("credits.txt")) {
            thanks.push((zone.to_string(), text));
        }
        for (file, name) in [("card", zone.to_string()), ("wide", format!("{zone}-wide")), ("above", format!("above-{zone}"))] {
            let of = |folder: &Path| folder.join("menu").join(file).with_extension("webp");
            let path = Some(of(&old.join(zone))).filter(|p| p.exists()).unwrap_or_else(|| of(&folder));
            if path.exists() {
                all.push((name, path));
            }
        }
    }
    all.sort();
    if let Some(two) = all.windows(2).find(|two| two[0].0 == two[1].0) {
        panic!("two zones are called the same: {} and {}", two[0].1.display(), two[1].1.display());
    }
    let mut out = String::from("static ALL: &[(&str, &[u8])] = &[\n");
    for (name, path) in all {
        writeln!(out, "    ({name:?}, include_bytes!({:?})),", path.display().to_string()).expect("a line");
    }
    out += "];\n";
    std::fs::write(to.join("pictures.rs"), out).expect("the list of pictures");

    let credits = root.join("web/credits.txt");
    println!("cargo::rerun-if-changed={}", credits.display());
    let credits = std::fs::read_to_string(credits).expect("the credits");
    let rest = credits.strip_prefix("CREDITS\n\n").expect("the credits begin with their name");
    thanks.sort();
    let thanks: String = thanks.into_iter().map(|t| t.1 + "\n").collect();
    std::fs::write(to.join("credits.txt"), format!("CREDITS\n\n{thanks}{rest}")).expect("the credits");
}

/// Where the pictures of zones lie that go out in an older state for one release: `tools/world/src/old.ts`. Most often the
/// folder is empty.
fn old_pictures(root: &Path, to: &Path) -> PathBuf {
    let (marks, tool) = (root.join("tools/world/old-zones.json"), root.join("tools/world/src/old.ts"));
    println!("cargo::rerun-if-changed={}", marks.display());
    println!("cargo::rerun-if-changed={}", tool.display());
    let folder = to.join("old-zones");
    let _ = std::fs::remove_dir_all(&folder);
    // An ordinary release needs no Node here.
    if std::fs::read_to_string(&marks).expect("the marks").trim() != "{}" {
        let done = Command::new("node").arg("--no-warnings").arg(&tool).arg("lay").arg(&folder).stdout(Stdio::null()).status();
        assert!(done.expect("node").success(), "the old zones' pictures: tools/world/src/old.ts says why above");
    }
    folder
}
