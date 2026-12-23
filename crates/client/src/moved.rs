//! Release 25 and those before it kept zones on disk as whole files. This moves them to where their pieces lie
//! now, so that nobody has to download them again.
//!
//! TAKE IT OUT WHEN THE ZONES ARE ONLINE IN THEIR NEW FORM: every file is new then anyway. That is this file,
//! and the places in `loader.rs`, `kept.rs` and `store.rs` that name it.

use bytemuck::{cast_slice, cast_slice_mut};
use format::Shard;
use gpu::js::obj;
use js_sys::Date;
use wasm_bindgen_futures::JsFuture;

use crate::kept::{FRONT, Keeper, MOST, sealed};
use crate::pieces::Pieces;
use crate::steps::{Steps, sleep};
use crate::store::{self, Disk, Hash, file_name};
use crate::zone::{Body, front_len};

/// So often the worker says how far it is and hears messages, in milliseconds. By time and not by bytes: a
/// slow phone needs much longer for the same.
const TURN_MS: f64 = 200.0;
/// For what a zone takes more in its new place, and for what else the page keeps.
const SPARE: u64 = 50 << 20;

/// The zones of this world whose old file is here. All other old files go now.
pub async fn old_files(zones: &[Hash]) -> Vec<(u32, Disk)> {
    let names: Vec<String> = zones.iter().map(file_name).collect();
    let here = store::tidy(&names).await;
    let mut old = Vec::new();
    for (zone, name) in (0..).zip(&names).filter(|(_, name)| here.contains(name)) {
        if let Ok(file) = store::open(name, "read-only").await {
            old.push((zone, file));
        }
    }
    old
}

/// Bytes of old files that are done with, of all there were.
struct Progress<'a> {
    steps: &'a Steps,
    done: u64,
    all: u64,
    said: f64,
}

impl Progress<'_> {
    /// To be called often. `more` bytes of the file that is being moved are done too.
    async fn at(&mut self, more: u64) {
        let now = Date::now();
        // The clock may have been put back.
        if (0.0..TURN_MS).contains(&(now - self.said)) {
            return;
        }
        self.said = now;
        let [done, all] = [self.done + more, self.all];
        let mb = |bytes: u64| bytes / 1_000_000;
        self.steps.at(&format!(
            "moving the saved zones: {} of {} MB",
            mb(done),
            mb(all)
        ));
        let value = obj(&[
            ("done", (done as f64).into()),
            ("total", (all as f64).into()),
        ]);
        self.steps.tell("moving", value.into());
        let _ = JsFuture::from(sleep(0)).await;
    }
}

/// Moves one zone after another, the smallest first, and each old file goes before the next one is read:
/// so both together never take more than the new place and one zone. What can't be moved is downloaded, and
/// nobody is told.
///
/// While another tab still runs the old release, its files can be read but not removed. They stay until a later
/// visit then, beside the new store: about 1.5 GB for 700 MB of zones (measured in Chrome).
pub async fn take_over(
    keeper: &mut Keeper,
    mut old: Vec<(u32, Disk)>,
    zones: &[Hash],
    steps: &Steps,
) {
    let most = store::room().await.unwrap_or(MOST).min(MOST);
    let mut left: u64 = old.iter().map(|(_, file)| file.size()).sum();
    old.sort_by_key(|(_, file)| file.size());
    let mut progress = Progress {
        steps,
        done: 0,
        all: left,
        said: 0.0,
    };
    for (zone, file) in old {
        let (hash, size) = (&zones[zone as usize], file.size());
        let mut put = Vec::new();
        // Old and new together never take more than the store may. And where the browser allows less, a
        // write would fail, and then nothing more is kept in this visit. So this one goes without being
        // moved, and makes room for the next.
        if left + keeper.length() + size + SPARE <= most {
            let _ = take(keeper, zone, &file, hash, &mut put, &mut progress).await;
        }
        left -= size;
        progress.done += size;
        if !keeper.flush() {
            put.iter().for_each(|&id| keeper.forget(id));
        }
        // Written down before the old one goes: the page may be closed at any time.
        keeper.save();
        drop(file);
        let _ = store::remove(&file_name(hash)).await;
    }
}

/// What is there of an old file, which may be only its start. Each piece is checked when it is read, as
/// any other on disk, and one that isn't right is downloaded then.
async fn take(
    keeper: &mut Keeper,
    zone: u32,
    file: &Disk,
    hash: &Hash,
    put: &mut Vec<(u32, u32)>,
    progress: &mut Progress<'_>,
) -> Result<(), String> {
    let len = front_len(file)?;
    if len as u64 > file.size() {
        return Err("only a part of its front is here".into());
    }
    let mut words = vec![0u32; len.div_ceil(4)];
    file.read(0, &mut cast_slice_mut(&mut words)[..len])?;
    let front = &cast_slice(&words)[..len];
    let shard = Shard::parse_front(front).map_err(|e| e.to_string())?;
    if shard.root.header.root_hash != *hash {
        return Err("another version".into());
    }
    let mut keep = |keeper: &mut Keeper, number: u32, bytes: &[u8]| {
        let id = (zone, number);
        if keeper.find(id).is_none() {
            if !keeper.has_free() {
                return Err("no room for more".to_string());
            }
            keeper.put(id, bytes).ok_or("no room for it")?;
            put.push(id);
        }
        Ok(())
    };
    for (number, part) in sealed(FRONT, front) {
        keep(keeper, number, &part)?;
    }
    let mut bytes = Vec::new();
    for (i, p) in (0..).zip(&Pieces::of(&shard)?.list) {
        if p.at + p.len as u64 > file.size() {
            break;
        }
        progress.at(p.at).await;
        if keeper.find((zone, i)).is_some() {
            continue; // moved on an earlier visit, when the old file couldn't go
        }
        bytes.resize(p.len as usize, 0);
        file.read(p.at, &mut bytes)?;
        keep(keeper, i, &bytes)?;
    }
    Ok(())
}
