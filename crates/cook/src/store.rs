//! Finished work, kept under the hash of everything it was made from: what goes in, the settings, and the text of the code
//! that makes it (`build.rs` finds out which files those are). The next cook takes it from there, so a change costs what it
//! touches. What comes out is the same to the byte with a store and without.
//!
//! It lies in the folder `COOK_STORE`. Without one, a cook of several rounds remembers its own work while it runs. Any number of cooks may use it at once: each only adds files
//! of its own, under names that no other has, and shows them once they are whole. A file holds pieces of work one behind
//! the other and at its end where each lies. Beyond `COOK_STORE_GB` (4) the files that nobody has used for longest go.

use rustc_hash::FxHashMap;
use std::fs::File;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, SystemTime};

const MAGIC: u32 = 0x3153_4b43; // CKS1
/// Bytes from which a file is closed and shown to others: a cook that is killed loses no more than that.
const FULL: u64 = 64 << 20;
/// A file that nobody finished is left behind by a cook that was killed.
const LEFT_BEHIND: Duration = Duration::from_secs(6 * 3600);

pub type Key = [u8; 16];

/// What a piece of work depends on, all of it, one after the other.
pub struct Asks(blake3::Hasher);
impl Asks {
    /// `kind` is what it is, `code` the hash of the files that make it.
    pub fn new(kind: &str, code: &str) -> Self {
        let mut h = blake3::Hasher::new();
        for t in [kind, code, env!("COOK_BUILT_WITH")] {
            h.update(&(t.len() as u64).to_le_bytes());
            h.update(t.as_bytes());
        }
        Self(h)
    }
    pub fn text(mut self, t: &str) -> Self {
        self.0.update(&(t.len() as u64).to_le_bytes());
        self.0.update(t.as_bytes());
        self
    }
    pub fn list<T: bytemuck::NoUninit>(mut self, l: &[T]) -> Self {
        self.0.update(&(l.len() as u64).to_le_bytes());
        self.0.update(bytemuck::cast_slice(l));
        self
    }
    pub fn key(self) -> Key {
        self.0.finalize().as_bytes()[..16].try_into().expect("a hash has 32 bytes")
    }
}

struct Segment {
    file: File,
    path: PathBuf,
    used: AtomicBool,
}
#[derive(Clone)]
struct Place {
    segment: Arc<Segment>,
    at: u64,
    len: u32,
}
/// The file that this cook is writing.
struct Own {
    segment: Arc<Segment>,
    at: u64,
    index: Vec<(Key, u32, u32)>,
}
pub struct Store {
    /// None: only while this process runs.
    dir: Option<PathBuf>,
    memory: Mutex<FxHashMap<Key, Vec<u8>>>,
    most: u64,
    places: Mutex<FxHashMap<Key, Place>>,
    own: Mutex<Option<Own>>,
    /// Set when the disk refuses: what is there is still used.
    full: AtomicBool,
    told: Mutex<FxHashMap<&'static str, [u64; 2]>>,
}

fn read_at(f: &File, to: &mut [u8], at: u64) -> std::io::Result<()> {
    #[cfg(unix)]
    return std::os::unix::fs::FileExt::read_exact_at(f, to, at);
    #[cfg(windows)]
    {
        let mut done = 0;
        while done < to.len() {
            match std::os::windows::fs::FileExt::seek_read(f, &mut to[done..], at + done as u64)? {
                0 => return Err(std::io::ErrorKind::UnexpectedEof.into()),
                n => done += n,
            }
        }
        Ok(())
    }
}
fn check(bytes: &[u8]) -> [u8; 8] {
    blake3::hash(bytes).as_bytes()[..8].try_into().expect("a hash has 32 bytes")
}

impl Store {
    pub fn open(dir: &Path, most: u64) -> std::io::Result<Self> {
        std::fs::create_dir_all(dir)?;
        let mut places = FxHashMap::default();
        for path in Self::files(dir, "seg") {
            // One that another cook has just thrown out, or that a full disk has cut off, is no loss.
            let _ = Self::read_index(&path, &mut places);
        }
        Ok(Self { dir: Some(dir.into()), most, places: Mutex::new(places), ..Self::in_memory() })
    }

    fn in_memory() -> Self {
        Self { dir: None, memory: Default::default(), most: 0, places: Default::default(), own: Default::default(), full: AtomicBool::new(false), told: Default::default() }
    }
    /// Whether the next cook has it too.
    pub fn lasts(&self) -> bool {
        self.dir.is_some()
    }

    /// Files of the store alone, by name, which begins with the time.
    fn files(dir: &Path, end: &str) -> Vec<PathBuf> {
        let ours = |p: &PathBuf| {
            p.extension().is_some_and(|e| e == end)
                && p.file_stem().and_then(|s| s.to_str()).is_some_and(|s| s.starts_with("cook-") && s[5..].bytes().all(|b| b.is_ascii_digit() || b == b'-'))
        };
        let mut all: Vec<PathBuf> = std::fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.path()).filter(ours).collect();
        all.sort();
        all
    }

    fn read_index(path: &Path, places: &mut FxHashMap<Key, Place>) -> std::io::Result<()> {
        let bad = || std::io::Error::from(std::io::ErrorKind::InvalidData);
        let file = File::open(path)?;
        let size = file.metadata()?.len();
        let mut end = [0; 24];
        read_at(&file, &mut end, size.checked_sub(24).ok_or_else(bad)?)?;
        let word = |at: usize| u32::from_le_bytes(end[at..at + 4].try_into().expect("4 bytes"));
        let (count, at) = (word(0) as u64, word(4) as u64);
        if word(20) != MAGIC || at + count * 24 + 24 != size {
            return Err(bad());
        }
        let mut index = vec![0; count as usize * 24];
        read_at(&file, &mut index, at)?;
        if check(&index) != end[8..16] {
            return Err(bad());
        }
        let segment = Arc::new(Segment { file, path: path.into(), used: AtomicBool::new(false) });
        for e in index.as_chunks::<24>().0 {
            let word = |at: usize| u32::from_le_bytes(e[at..at + 4].try_into().expect("4 bytes"));
            let key: Key = e[..16].try_into().expect("16 bytes");
            places.insert(key, Place { segment: segment.clone(), at: word(16) as u64, len: word(20) });
        }
        Ok(())
    }

    pub fn get(&self, key: &Key) -> Option<Vec<u8>> {
        if self.dir.is_none() {
            return self.memory.lock().ok()?.get(key).cloned();
        }
        let place = self.places.lock().ok()?.get(key).cloned()?;
        let mut bytes = vec![0; place.len as usize + 8];
        read_at(&place.segment.file, &mut bytes, place.at).ok()?;
        let sum = bytes.split_off(place.len as usize);
        (check(&bytes)[..] == sum[..]).then(|| {
            place.segment.used.store(true, Ordering::Relaxed);
            bytes
        })
    }

    pub fn put(&self, key: Key, bytes: &[u8]) {
        let Some(dir) = &self.dir else {
            if let Ok(mut m) = self.memory.lock() {
                m.insert(key, bytes.to_vec());
            }
            return;
        };
        if self.full.load(Ordering::Relaxed) || bytes.len() as u64 > FULL * 8 {
            return;
        }
        if let Err(e) = self.write(dir, key, bytes)
            && !self.full.swap(true, Ordering::Relaxed)
        {
            eprintln!("cook: nothing more is kept in {}: {e}", dir.display());
        }
    }

    fn write(&self, dir: &Path, key: Key, bytes: &[u8]) -> std::io::Result<()> {
        use std::io::Write;
        let mut all = Vec::with_capacity(bytes.len() + 8);
        all.extend_from_slice(bytes);
        all.extend_from_slice(&check(bytes));
        let Ok(mut own) = self.own.lock() else { return Ok(()) };
        if own.is_none() {
            static NEXT: AtomicU64 = AtomicU64::new(0);
            let now = SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).unwrap_or_default().as_millis();
            let name = format!("cook-{now:013}-{}-{}.part", std::process::id(), NEXT.fetch_add(1, Ordering::Relaxed));
            let path = dir.join(name);
            let file = File::options().read(true).write(true).create_new(true).open(&path)?;
            *own = Some(Own { segment: Arc::new(Segment { file, path, used: AtomicBool::new(false) }), at: 0, index: vec![] });
        }
        let Some(o) = own.as_mut() else { return Ok(()) };
        (&o.segment.file).write_all(&all)?;
        let place = Place { segment: o.segment.clone(), at: o.at, len: bytes.len() as u32 };
        o.index.push((key, o.at as u32, place.len));
        o.at += all.len() as u64;
        if let Ok(mut p) = self.places.lock() {
            p.insert(key, place);
        }
        if o.at >= FULL {
            Self::finish(own.take())?;
        }
        Ok(())
    }

    fn finish(own: Option<Own>) -> std::io::Result<()> {
        use std::io::Write;
        let Some(o) = own else { return Ok(()) };
        let mut index = Vec::with_capacity(o.index.len() * 24);
        for (key, at, len) in &o.index {
            index.extend_from_slice(key);
            index.extend_from_slice(&at.to_le_bytes());
            index.extend_from_slice(&len.to_le_bytes());
        }
        let sum = check(&index);
        index.extend_from_slice(&(o.index.len() as u32).to_le_bytes());
        index.extend_from_slice(&(o.at as u32).to_le_bytes());
        index.extend_from_slice(&sum);
        index.extend_from_slice(&[0; 4]);
        index.extend_from_slice(&MAGIC.to_le_bytes());
        (&o.segment.file).write_all(&index)?;
        std::fs::rename(&o.segment.path, o.segment.path.with_extension("seg"))
    }

    /// Shows what this cook has added, and throws out what nobody has used for longest until the rest has room.
    pub fn close(&self) -> std::io::Result<()> {
        let Some(dir) = &self.dir else { return Ok(()) };
        if let Ok(mut own) = self.own.lock() {
            Self::finish(own.take())?;
        }
        let now = SystemTime::now();
        if let Ok(places) = self.places.lock() {
            for s in places.values().map(|p| &p.segment).filter(|s| s.used.swap(false, Ordering::Relaxed)) {
                let _ = s.file.set_modified(now);
            }
        }
        let age = |p: &Path| std::fs::metadata(p).ok().and_then(|m| Some((m.modified().ok()?, m.len())));
        for p in Self::files(dir, "part") {
            if age(&p).is_some_and(|(at, _)| now.duration_since(at).is_ok_and(|d| d > LEFT_BEHIND)) {
                let _ = std::fs::remove_file(p);
            }
        }
        let mut all: Vec<_> = Self::files(dir, "seg").into_iter().filter_map(|p| age(&p).map(|(at, n)| (at, p, n))).collect();
        all.sort();
        let mut size: u64 = all.iter().map(|a| a.2).sum();
        for (_, p, n) in all {
            if size <= self.most {
                break;
            }
            let _ = std::fs::remove_file(p);
            size -= n;
        }
        Ok(())
    }

    fn count(&self, kind: &'static str, hit: bool) {
        if let Ok(mut t) = self.told.lock() {
            t.entry(kind).or_default()[usize::from(hit)] += 1;
        }
    }
    /// How much was there of each kind since the last call, in one line.
    pub fn told(&self) -> String {
        let all = self.told.lock().map(|mut t| std::mem::take(&mut *t)).unwrap_or_default();
        let mut all: Vec<_> = all.into_iter().collect();
        all.sort();
        all.iter().map(|(k, [made, had])| format!("{k} {had} of {}", made + had)).collect::<Vec<_>>().join(", ")
    }
}

static REMEMBER: AtomicBool = AtomicBool::new(false);
/// This process will do the same work more than once: without a folder it remembers. To be called before all else.
pub fn remember() {
    REMEMBER.store(true, Ordering::Relaxed);
}

/// The store that this process uses, if any.
pub fn store() -> Option<&'static Store> {
    static STORE: OnceLock<Option<Store>> = OnceLock::new();
    STORE
        .get_or_init(|| {
            let Some(dir) = std::env::var_os("COOK_STORE").filter(|d| !d.is_empty()) else {
                return REMEMBER.load(Ordering::Relaxed).then(Store::in_memory);
            };
            let gb = std::env::var("COOK_STORE_GB").ok().and_then(|v| v.parse::<f64>().ok()).unwrap_or(4.0);
            Store::open(Path::new(&dir), (gb * 1e9) as u64)
                .map_err(|e| eprintln!("cook: no store in {}: {e}", dir.to_string_lossy()))
                .ok()
        })
        .as_ref()
}

/// Takes a piece of work from the store, or makes it and keeps it. `read` gives None for bytes that it can't use.
pub fn kept<T>(kind: &'static str, key: impl FnOnce() -> Key, read: impl FnOnce(&[u8]) -> Option<T>, make: impl FnOnce() -> T, write: impl FnOnce(&T) -> Vec<u8>) -> T {
    let Some(store) = store() else { return make() };
    let key = key();
    if let Some(had) = store.get(&key).and_then(|b| read(&b)) {
        store.count(kind, true);
        return had;
    }
    store.count(kind, false);
    let made = make();
    store.put(key, &write(&made));
    made
}

/// `zstd` at a level that takes long, for what is packed the same again and again.
pub fn packed(raw: &[u8], level: i32) -> Vec<u8> {
    let key = || Asks::new("zstd", "1").list(&[level]).list(raw).key();
    kept("packing", key, |b| Some(b.to_vec()), || zstd::bulk::compress(raw, level).expect("zstd into memory"), Vec::clone)
}

/// To be called at the end of a run.
pub fn close() {
    if let Some(s) = store()
        && let Err(e) = s.close()
    {
        eprintln!("cook: what this cook made isn't kept: {e}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn folder(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("cook-store-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        d
    }
    fn key(n: u32) -> Key {
        Asks::new("test", "1").list(&[n]).key()
    }

    #[test]
    fn what_one_cook_keeps_the_next_one_has() {
        let d = folder("next");
        let (a, b) = (Store::open(&d, 1 << 30).unwrap(), Store::open(&d, 1 << 30).unwrap());
        // Two at once, one of them the same work.
        (0..100u32).for_each(|n| a.put(key(n), &n.to_le_bytes()));
        (50..150u32).for_each(|n| b.put(key(n), &n.to_le_bytes()));
        assert_eq!(a.get(&key(7)).unwrap(), 7u32.to_le_bytes(), "its own work, before it is shown");
        assert!(b.get(&key(7)).is_none() && Store::open(&d, 1 << 30).unwrap().get(&key(7)).is_none());
        a.close().unwrap();
        b.close().unwrap();
        let c = Store::open(&d, 1 << 30).unwrap();
        assert!((0..150u32).all(|n| c.get(&key(n)).unwrap() == n.to_le_bytes()));
        std::fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn a_damaged_piece_counts_as_none() {
        let d = folder("damaged");
        let a = Store::open(&d, 1 << 30).unwrap();
        a.put(key(1), &[1; 100]);
        a.put(key(2), &[2; 100]);
        a.close().unwrap();
        let path = Store::files(&d, "seg").pop().unwrap();
        let mut bytes = std::fs::read(&path).unwrap();
        bytes[50] ^= 1;
        std::fs::write(&path, &bytes).unwrap();
        let b = Store::open(&d, 1 << 30).unwrap();
        assert!(b.get(&key(1)).is_none() && b.get(&key(2)).unwrap() == [2; 100]);
        // Cut off.
        std::fs::write(&path, &bytes[..150]).unwrap();
        assert!(Store::open(&d, 1 << 30).unwrap().get(&key(2)).is_none());
        std::fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn what_nobody_used_for_longest_goes_first_and_nothing_else_in_the_folder() {
        let d = folder("full");
        for n in 0..4u32 {
            let s = Store::open(&d, 1 << 30).unwrap();
            s.put(key(n), &[n as u8; 1000]);
            s.close().unwrap();
            let at = SystemTime::now() - Duration::from_secs(1000 - n as u64);
            for p in Store::files(&d, "seg").iter().skip(n as usize) {
                File::options().write(true).open(p).unwrap().set_modified(at).unwrap();
            }
        }
        std::fs::write(d.join("somebody-elses.seg"), [0; 5000]).unwrap();
        let s = Store::open(&d, 2500).unwrap();
        assert!(s.get(&key(0)).is_some(), "used now, so the oldest no longer");
        s.close().unwrap();
        let left = Store::open(&d, 2500).unwrap();
        assert_eq!([0, 1, 2, 3].map(|n| left.get(&key(n)).is_some()), [true, false, false, true]);
        assert!(d.join("somebody-elses.seg").exists());
        std::fs::remove_dir_all(&d).unwrap();
    }
}
