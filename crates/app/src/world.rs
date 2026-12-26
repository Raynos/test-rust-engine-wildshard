//! The world's files. All of it lies in the .app, so a start needs no line. A newer world can lie beside
//! it, in the program's own folder, and of that only the files that differ.
//!
//! `files.json` stands with each world: which engine it fits, when it was made, and each file's size and
//! SHA-256. `--update FROM` compares such a list, on a server or in a folder, with what is here, and
//! gets what is new. It goes on where it stopped, checks each file, and writes its own list last. The next
//! start takes the newer world, or the one in the .app if anything about the newer one is wrong.

use std::collections::{BTreeMap, HashMap};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use serde::{Deserialize, Serialize};

const LIST: &str = "files.json";

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct List {
    /// Which engine it fits: `engine()`.
    pub engine: String,
    /// Seconds since 1970.
    pub made: u64,
    /// Size and SHA-256 of each.
    pub files: BTreeMap<String, (u64, String)>,
}

/// What this program's engine understands. Tables that other code made are of no use to it.
pub fn engine() -> String {
    client::native::FITS.into()
}

impl List {
    fn read(folder: &Path) -> Option<List> {
        serde_json::from_slice(&fs::read(folder.join(LIST)).ok()?).ok()
    }
    /// No name leads out of the folder, and no sum is anything but one.
    fn is_sound(&self) -> bool {
        let is_name = |n: &str| {
            let is_plain = |c: char| c.is_ascii_alphanumeric() || "-_.".contains(c);
            !n.is_empty() && !n.starts_with('.') && n.chars().all(is_plain)
        };
        let is_sum = |s: &str| s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit());
        let mut all = self.files.iter();
        all.all(|(name, (_, sum))| is_name(name) && is_sum(sum))
    }
    /// The files that aren't the same in `other`.
    fn unlike(&self, other: &List) -> Vec<(&String, u64, &String)> {
        let all = self.files.iter();
        all.filter(|(name, (_, sum))| other.files.get(*name).is_none_or(|o| o.1 != *sum))
            .map(|(name, (size, sum))| (name, *size, sum))
            .collect()
    }
}

/// Makes the list for a folder with a world. For `mac/bundle.sh`.
pub fn write_list(folder: &Path, made: u64) -> Result<(), String> {
    let mut list = List {
        engine: engine(),
        made,
        ..List::default()
    };
    let text = |e: std::io::Error| format!("{}: {e}", folder.display());
    for f in fs::read_dir(folder).map_err(text)? {
        let path = f.map_err(text)?.path();
        let name = path.file_name().and_then(|n| n.to_str()).unwrap_or(LIST);
        if name != LIST {
            let size = path.metadata().map_err(text)?.len();
            list.files.insert(name.into(), (size, sum(&path)?));
        }
    }
    if !list.is_sound() {
        return Err("a file's name has signs in it that a list can't have".into());
    }
    let list = serde_json::to_vec_pretty(&list).map_err(|e| e.to_string())?;
    fs::write(folder.join(LIST), list).map_err(text)
}

fn sum(file: &Path) -> Result<String, String> {
    let out = Command::new("/usr/bin/shasum")
        .args(["-a", "256", "--"])
        .arg(file)
        .output()
        .map_err(|e| e.to_string())?;
    let text = String::from_utf8_lossy(&out.stdout).to_string();
    let sum = text.split_whitespace().next().map(String::from);
    sum.filter(|s| s.len() == 64)
        .ok_or(format!("{} has no sum", file.display()))
}

/// The files that take the place of those in the .app, by their names. None if there is nothing newer, or
/// any of it doesn't fit: a world is only of use as a whole.
pub fn newer(own: &Path, beside: &Path) -> HashMap<String, PathBuf> {
    let find = || {
        let (own, new) = (List::read(own)?, List::read(beside)?);
        if new.engine != engine() || new.made <= own.made || !new.is_sound() {
            return None;
        }
        let mut found = HashMap::new();
        for (name, size, sum) in new.unlike(&own) {
            let file = beside.join(sum);
            if file.metadata().ok()?.len() != size {
                return None;
            }
            found.insert(name.clone(), file);
        }
        Some(found)
    };
    find().unwrap_or_default()
}

/// Gets one file from a server or a folder. What is there of `to` already isn't fetched again.
fn get(from: &str, name: &str, to: &Path) -> Result<(), String> {
    if from.starts_with("https://") || from.starts_with("http://127.0.0.1") {
        // Every Mac has it. It goes on where it was, and tries again by itself.
        let done = Command::new("/usr/bin/curl")
            .args(["--fail", "--silent", "--show-error", "--location"])
            .args(["--proto", "=https,http", "--proto-redir", "=https"])
            .args(["--retry", "5", "--connect-timeout", "15"])
            .args(["--speed-limit", "1", "--speed-time", "30"])
            .args(["--continue-at", "-", "--output"])
            .arg(to)
            .arg(format!("{}/{name}", from.trim_end_matches('/')))
            .output()
            .map_err(|e| e.to_string())?;
        let why = String::from_utf8_lossy(&done.stderr).trim().to_string();
        return if done.status.success() {
            Ok(())
        } else {
            Err(why)
        };
    }
    if from.contains("://") {
        return Err(format!("{from} is no address for a world"));
    }
    let file = Path::new(from).join(name);
    let done = fs::copy(&file, to).map_err(|e| format!("{}: {e}", file.display()));
    done.map(drop)
}

/// Brings the folder beside the .app up to the world at `from`. Returns how many files and bytes came.
pub fn update(own: &Path, beside: &Path, from: &str) -> Result<(usize, u64), String> {
    let text = |e: std::io::Error| format!("{}: {e}", beside.display());
    fs::create_dir_all(beside).map_err(text)?;
    let has = List::read(own).ok_or("this app's world has no list")?;
    let asked = beside.join("asked.json");
    let _ = fs::remove_file(&asked);
    get(from, LIST, &asked)?;
    let new = fs::read(&asked).map_err(text)?;
    let new: List = serde_json::from_slice(&new).map_err(|e| format!("its list: {e}"))?;
    if !new.is_sound() {
        return Err("its list makes no sense".into());
    }
    if new.engine != engine() {
        return Err("that world is for another version of the app".into());
    }
    let is_here = List::read(beside).is_some_and(|l| l == new);
    if new.made <= has.made || is_here {
        return Ok((0, 0));
    }
    let (mut files, mut bytes) = (0, 0);
    let wanted = new.unlike(&has);
    for (name, size, sum_) in &wanted {
        let file = beside.join(sum_);
        if file.metadata().is_ok_and(|m| m.len() == *size) {
            continue;
        }
        let part = beside.join(format!("{sum_}.part"));
        // One that came whole, but was never checked, can't be asked to go on.
        if part.metadata().is_ok_and(|m| m.len() >= *size) && sum(&part)? != **sum_ {
            fs::remove_file(&part).map_err(text)?;
        }
        if part.metadata().map_or(0, |m| m.len()) != *size {
            get(from, name, &part)?;
        }
        if sum(&part)? != **sum_ {
            let _ = fs::remove_file(&part);
            return Err(format!("{name} came broken"));
        }
        fs::rename(&part, &file).map_err(text)?;
        (files, bytes) = (files + 1, bytes + size);
    }
    // From here on it counts. The world that runs now goes on with the files it has open.
    fs::rename(&asked, beside.join(LIST)).map_err(text)?;
    let keeps: Vec<&str> = wanted.iter().map(|w| &w.2[..]).chain([LIST]).collect();
    for f in fs::read_dir(beside).map_err(text)?.flatten() {
        if !f.file_name().to_str().is_some_and(|n| keeps.contains(&n)) {
            let _ = fs::remove_file(f.path());
        }
    }
    Ok((files, bytes))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_what_changed_comes_and_only_a_whole_world_counts() {
        let all = std::env::temp_dir().join(format!("wildshard-world-{}", std::process::id()));
        let [own, theirs, beside] = ["own", "theirs", "beside"].map(|n| all.join(n));
        for f in [&own, &theirs] {
            fs::create_dir_all(f).unwrap();
            fs::write(f.join("a.wshard"), "the same").unwrap();
        }
        fs::write(own.join("b.wshard"), "old").unwrap();
        fs::write(theirs.join("b.wshard"), "newer").unwrap();
        fs::write(theirs.join("c.wshard"), "one more").unwrap();
        write_list(&own, 100).unwrap();
        write_list(&theirs, 200).unwrap();
        let from = theirs.to_str().unwrap();
        assert!(newer(&own, &beside).is_empty());
        assert_eq!(update(&own, &beside, from), Ok((2, 5 + 8)));
        assert_eq!(update(&own, &beside, from), Ok((0, 0)));
        let found = newer(&own, &beside);
        assert_eq!(found.len(), 2);
        assert_eq!(fs::read_to_string(&found["b.wshard"]).unwrap(), "newer");
        // Cut short, or older than the app: the app's own world.
        fs::write(&found["b.wshard"], "new").unwrap();
        assert!(newer(&own, &beside).is_empty());
        write_list(&own, 300).unwrap();
        assert_eq!(update(&own, &beside, from), Ok((0, 0)));
        // One that is broken on its way isn't taken.
        fs::write(theirs.join("c.wshard"), "one mora").unwrap();
        write_list(&own, 100).unwrap();
        fs::remove_dir_all(&beside).unwrap();
        assert!(update(&own, &beside, from).unwrap_err().contains("broken"));
        assert!(newer(&own, &beside).is_empty());
        fs::remove_dir_all(all).unwrap();
    }

    #[test]
    fn a_list_can_not_lead_anywhere_else() {
        let mut l = List::default();
        l.files.insert("../x".into(), (1, "0".repeat(64)));
        assert!(!l.is_sound());
        l.files = [("x".into(), (1, "../../x".into()))].into();
        assert!(!l.is_sound());
    }
}
