//! `fetch` from a folder, and a folder in place of the browser's own store.

use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io;
use std::os::unix::fs::{FileExt, MetadataExt};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, OnceLock};

use crate::aside;
use crate::bytes::{ArrayBuffer, Uint8Array, buffer_of};
use crate::promise::Promise;
use crate::thread::{DedicatedWorkerGlobalScope, later};
use crate::value::{Array, JsCast, JsValue, Object, sort};

type Said = Result<JsValue, JsValue>;

/// What the page would find under `./data/`.
static DATA: OnceLock<PathBuf> = OnceLock::new();
/// Files that are taken instead of those with the same names there.
static INSTEAD: OnceLock<HashMap<String, PathBuf>> = OnceLock::new();
/// Where the program may keep files of its own.
static STORE: OnceLock<PathBuf> = OnceLock::new();

/// Bytes that `fetch` has brought.
static FETCHED: AtomicU64 = AtomicU64::new(0);

/// How many bytes came from the data folder so far. What lies in the store isn't among them.
pub fn fetched() -> u64 {
    FETCHED.load(Ordering::Relaxed)
}
fn count(bytes: &[u8]) {
    FETCHED.fetch_add(bytes.len() as u64, Ordering::Relaxed);
}

/// Before any thread asks for a file. Without `store` nothing is written to disk.
pub fn use_folders(data: PathBuf, store: Option<PathBuf>) {
    let _ = DATA.set(data);
    if let Some(store) = store {
        let _ = STORE.set(store);
    }
}

/// Also before any thread asks: these files take the place of those in the data folder.
pub fn use_instead(files: HashMap<String, PathBuf>) {
    let _ = INSTEAD.set(files);
}
/// Where the file with this name lies.
pub fn path_of(name: &str) -> Option<PathBuf> {
    let is_inside = Path::new(name)
        .components()
        .all(|c| matches!(c, Component::Normal(_)));
    let other = INSTEAD.get().and_then(|i| i.get(name)).cloned();
    let own = || DATA.get().map(|d| d.join(name));
    is_inside.then(|| other.or_else(own))?
}

fn says(e: &io::Error) -> JsValue {
    JsValue::from(Object::new()).with("message", e.to_string())
}

/// Bytes that one read brings.
const CHUNK: u64 = 256 << 10;

fn file_of(url: &str) -> Option<PathBuf> {
    path_of(url.strip_prefix("./data/")?)
}

struct Answer {
    status: u16,
    headers: Vec<(&'static str, String)>,
    /// The file, and which bytes of it.
    body: Option<(Arc<File>, u64, u64)>,
}
impl Answer {
    fn empty(status: u16, headers: Vec<(&'static str, String)>) -> Answer {
        Answer {
            status,
            headers,
            body: None,
        }
    }
}

/// The first and the last byte that `Range` asks for.
fn range_of(asked: &str, size: u64) -> Option<(u64, u64)> {
    let (from, to) = asked.strip_prefix("bytes=")?.split_once('-')?;
    let last = size.checked_sub(1)?;
    let to = if to.is_empty() {
        last
    } else {
        to.parse::<u64>().ok()?.min(last)
    };
    let from = from.parse().ok()?;
    (from <= to).then_some((from, to))
}

/// `asked`: the bytes that `Range` names. `same`: only of this version.
fn answer(url: &str, asked: Option<String>, same: Option<String>) -> io::Result<Answer> {
    let file = match file_of(url).map(File::open) {
        Some(Ok(file)) => file,
        Some(Err(e)) if e.kind() != io::ErrorKind::NotFound => return Err(e),
        _ => return Ok(Answer::empty(404, Vec::new())),
    };
    let about = file.metadata()?;
    let size = about.len();
    let version = format!("\"{size:x}-{:x}-{:x}\"", about.mtime(), about.mtime_nsec());
    let same = same.is_none_or(|v| v == version);
    let asked = asked.filter(|_| same);
    let mut said = vec![("etag", version)];
    let (status, from, to) = match asked {
        None => (200, 0, size),
        Some(asked) => match range_of(&asked, size) {
            Some((from, last)) => {
                said.push(("content-range", format!("bytes {from}-{last}/{size}")));
                (206, from, last + 1)
            }
            None => {
                said.push(("content-range", format!("bytes */{size}")));
                return Ok(Answer::empty(416, said));
            }
        },
    };
    said.push(("content-length", (to - from).to_string()));
    Ok(Answer {
        status,
        headers: said,
        body: Some((Arc::new(file), from, to)),
    })
}

impl DedicatedWorkerGlobalScope {
    /// The disk may take its time, so nobody waits for it on their own thread.
    pub fn fetch_with_str_and_init(&self, url: &str, ask: &RequestInit) -> Promise {
        let headers = ask.field("headers");
        let [asked, same] = ["Range", "If-Range"].map(|n| headers.field(n).as_string());
        let url = url.to_string();
        aside::promise(
            move || answer(&url, asked, same),
            |said| match said {
                Ok(a) => Ok(JsValue::host(a)),
                Err(e) => Err(says(&e)),
            },
        )
    }
}

sort!(RequestInit: Object, JsValue::is_object);
sort!(Response: Object, |v| v.as_host::<Answer>().is_some());

impl Response {
    fn answer(&self) -> &Answer {
        self.as_host().expect("an answer")
    }
    pub fn status(&self) -> u16 {
        self.answer().status
    }
    pub fn ok(&self) -> bool {
        (200..300).contains(&self.status())
    }
    pub fn headers(&self) -> Headers {
        Headers(self.answer().headers.clone())
    }
    pub fn body(&self) -> Option<ReadableStream> {
        let (file, from, to) = self.answer().body.clone()?;
        let at = Cell::new(from);
        Some(JsValue::host(Stream { file, at, to }).into())
    }
    pub fn array_buffer(&self) -> Result<Promise, JsValue> {
        let Some((file, from, to)) = self.answer().body.clone() else {
            return Ok(Promise::done(Ok(buffer_of(Vec::new()))));
        };
        let read = move || {
            let mut all = vec![0; (to - from) as usize];
            file.read_exact_at(&mut all, from).map(|()| all)
        };
        Ok(aside::promise(read, |read| match read {
            Ok(all) => {
                count(&all);
                Ok(buffer_of(all))
            }
            Err(e) => Err(says(&e)),
        }))
    }
}

pub struct Headers(Vec<(&'static str, String)>);
impl Headers {
    pub fn get(&self, name: &str) -> Result<Option<String>, JsValue> {
        let found = self.0.iter().find(|h| h.0.eq_ignore_ascii_case(name));
        Ok(found.map(|h| h.1.clone()))
    }
}

struct Stream {
    file: Arc<File>,
    at: Cell<u64>,
    to: u64,
}
impl Stream {
    fn next(&self) -> Said {
        let at = self.at.get();
        let mut part = vec![0; (self.to.saturating_sub(at)).min(CHUNK) as usize];
        self.file
            .read_exact_at(&mut part, at)
            .map_err(|e| says(&e))?;
        count(&part);
        self.at.set(at + part.len() as u64);
        let is_done = part.is_empty();
        let said = JsValue::from(Object::new()).with("done", is_done);
        Ok(match is_done {
            true => said,
            false => said.with("value", Uint8Array::owning(part)),
        })
    }
}
sort!(ReadableStream: Object, |v| v.as_host::<Stream>().is_some());
sort!(ReadableStreamDefaultReader: Object, |v| v.as_host::<Stream>().is_some());
impl ReadableStream {
    /// The stream reads itself.
    pub fn get_reader(&self) -> Object {
        JsValue::from(self).into()
    }
}
impl ReadableStreamDefaultReader {
    /// Messages may come in between two reads.
    pub fn read(&self) -> Promise {
        let from = self.clone();
        Promise::new(&mut |yes, no| {
            let from = from.clone();
            later(move || {
                let stream: &Stream = from.as_host().expect("a stream");
                let _ = match stream.next() {
                    Ok(part) => yes.call1(&JsValue::UNDEFINED, &part),
                    Err(e) => no.call1(&JsValue::UNDEFINED, &e),
                };
            });
        })
    }
    pub fn cancel(&self) -> Promise {
        if let Some(s) = self.as_host::<Stream>() {
            s.at.set(s.to);
        }
        Promise::done(Ok(JsValue::UNDEFINED))
    }
}

/// A file from a disk is read at once, so there is nothing to call back.
pub struct AbortController;
impl AbortController {
    pub fn new() -> Result<AbortController, JsValue> {
        Ok(AbortController)
    }
    pub fn signal(&self) -> AbortSignal {
        Object::new().unchecked_into()
    }
    pub fn abort(&self) {}
}
sort!(AbortSignal: Object, JsValue::is_object);

pub struct Url(String);
impl Url {
    pub fn new_with_base(url: &str, base: &str) -> Result<Url, JsValue> {
        let name = url.strip_prefix("./").unwrap_or(url);
        Ok(Url(format!("{base}{name}")))
    }
    pub fn href(&self) -> String {
        self.0.clone()
    }
    /// The app starts its threads itself and refuses none, so nobody gets as far as this.
    pub fn create_object_url_with_blob(_: &Blob) -> Result<String, JsValue> {
        Err("the app has no address for bytes in memory".into())
    }
}

// The store.

struct Store(PathBuf);
struct Folder(PathBuf);
struct Known(PathBuf);
struct Opened(RefCell<Option<File>>);

pub(crate) fn storage() -> Option<JsValue> {
    STORE.get().map(|s| JsValue::host(Store(s.clone())))
}

sort!(StorageManager: Object, |v| v.as_host::<Store>().is_some());
sort!(FileSystemDirectoryHandle: Object, |v| v.as_host::<Folder>().is_some());
sort!(FileSystemFileHandle: Object, |v| v.as_host::<Known>().is_some());
sort!(FileSystemSyncAccessHandle: Object, |v| v.as_host::<Opened>().is_some());
sort!(FileSystemSyncAccessHandleOptions: Object, JsValue::is_object);

fn done(said: io::Result<JsValue>) -> Promise {
    Promise::done(said.map_err(|e| says(&e)))
}

impl StorageManager {
    pub fn get_directory(&self) -> Promise {
        let store: &Store = self.as_host().expect("a store");
        done(fs::create_dir_all(&store.0).map(|()| JsValue::host(Folder(store.0.clone()))))
    }
    /// The disk may be as full as it likes: writing says so.
    pub fn estimate(&self) -> Result<Promise, JsValue> {
        let room = JsValue::from(Object::new()).with("quota", 1e12);
        Ok(Promise::done(Ok(room)))
    }
}

macro_rules! options {
    ($($name:ident { $($set:ident $field:ident: $t:ty),* })*) => {$(
        #[derive(Default)]
        pub struct $name { $($field: Cell<$t>),* }
        impl $name {
            #[allow(clippy::new_without_default)]
            pub fn new() -> $name {
                $name::default()
            }
            $(pub fn $set(&self, v: $t) {
                self.$field.set(v);
            })*
        }
    )*};
}
options! {
    FileSystemGetDirectoryOptions { set_create create: bool }
    FileSystemGetFileOptions { set_create create: bool }
    FileSystemReadWriteOptions { set_at at: f64 }
}

impl FileSystemDirectoryHandle {
    fn inside(&self, name: &str) -> PathBuf {
        self.as_host::<Folder>().expect("a folder").0.join(name)
    }
    pub fn get_directory_handle_with_options(
        &self,
        name: &str,
        how: &FileSystemGetDirectoryOptions,
    ) -> Promise {
        let at = self.inside(name);
        let made = match how.create.get() {
            true => fs::create_dir_all(&at),
            false => fs::metadata(&at).map(drop),
        };
        done(made.map(|()| JsValue::host(Folder(at))))
    }
    pub fn get_file_handle_with_options(
        &self,
        name: &str,
        how: &FileSystemGetFileOptions,
    ) -> Promise {
        let at = self.inside(name);
        let mut open = File::options();
        let made = match how.create.get() {
            true => open.append(true).create(true).open(&at).map(drop),
            false => fs::metadata(&at).map(drop),
        };
        done(made.map(|()| JsValue::host(Known(at))))
    }
    pub fn remove_entry(&self, name: &str) -> Promise {
        done(fs::remove_file(self.inside(name)).map(|()| JsValue::UNDEFINED))
    }
    pub fn keys(&self) -> AsyncIterator {
        let list = fs::read_dir(self.inside(""));
        let names = list.into_iter().flatten().flatten();
        let names = names.filter_map(|e| e.file_name().into_string().ok());
        let names: Array = names.map(JsValue::from).collect();
        JsValue::from(names).into()
    }
}

sort!(AsyncIterator: Object, |v| v.as_list().is_some());
impl AsyncIterator {
    #[allow(clippy::should_implement_trait)]
    pub fn next(&self) -> Result<Promise, JsValue> {
        let value = self.unchecked_ref::<Array>().shift();
        let done = value.is_undefined();
        let said = JsValue::from(Object::new()).with("value", value);
        Ok(Promise::done(Ok(said.with("done", done))))
    }
}

impl FileSystemFileHandle {
    /// Others are kept out as `mode` says, those of other programs too.
    pub fn create_sync_access_handle_with_options(
        &self,
        how: &FileSystemSyncAccessHandleOptions,
    ) -> Promise {
        let known: &Known = self.as_host().expect("a file");
        let mode = how.field("mode").as_string().unwrap_or_default();
        let open = || {
            let writes = mode != "read-only";
            let file = File::options().read(true).write(writes).open(&known.0)?;
            match &mode[..] {
                "read-only" => file.try_lock_shared()?,
                "readwrite-unsafe" => {}
                _ => file.try_lock()?,
            }
            Ok(JsValue::host(Opened(RefCell::new(Some(file)))))
        };
        done(open())
    }
}

impl FileSystemSyncAccessHandle {
    fn file<T>(&self, f: impl FnOnce(&File) -> io::Result<T>) -> Result<T, JsValue> {
        let opened: &Opened = self.as_host().expect("an open file");
        let file = opened.0.borrow();
        let file = file.as_ref().ok_or("the file is closed")?;
        f(file).map_err(|e| says(&e))
    }
    pub fn close(&self) {
        if let Some(o) = self.as_host::<Opened>() {
            // A program that is just being started has this file too for a moment, and would keep the lock.
            if let Some(file) = o.0.take() {
                let _ = file.unlock();
            }
        }
    }
    pub fn flush(&self) -> Result<(), JsValue> {
        self.file(File::sync_data)
    }
    pub fn get_size(&self) -> Result<f64, JsValue> {
        self.file(|f| Ok(f.metadata()?.len() as f64))
    }
    pub fn truncate_with_f64(&self, size: f64) -> Result<(), JsValue> {
        self.file(|f| f.set_len(size as u64))
    }
    pub fn truncate_with_u32(&self, size: u32) -> Result<(), JsValue> {
        self.truncate_with_f64(size as f64)
    }
    pub fn write_with_u8_array_and_options(
        &self,
        bytes: &[u8],
        how: &FileSystemReadWriteOptions,
    ) -> Result<f64, JsValue> {
        self.file(|f| f.write_all_at(bytes, how.at.get() as u64))?;
        Ok(bytes.len() as f64)
    }
    pub fn write_with_js_u8_array_and_options(
        &self,
        bytes: &Uint8Array,
        how: &FileSystemReadWriteOptions,
    ) -> Result<f64, JsValue> {
        let len = bytes.length() as usize;
        bytes
            .view()
            .with(0..len, |b| self.write_with_u8_array_and_options(b, how))
    }
    pub fn read_with_u8_array_and_options(
        &self,
        out: &mut [u8],
        how: &FileSystemReadWriteOptions,
    ) -> Result<f64, JsValue> {
        self.file(|f| {
            let (mut n, at) = (0, how.at.get() as u64);
            while n < out.len() {
                match f.read_at(&mut out[n..], at + n as u64)? {
                    0 => break,
                    more => n += more,
                }
            }
            Ok(n as f64)
        })
    }
}

/// Bytes in memory. Only zones that no world vouches for go there.
struct Heap(Vec<u8>);
sort!(Blob: Object, |v| v.as_host::<Heap>().is_some());
impl Blob {
    pub(crate) fn bytes(&self) -> &[u8] {
        &self.as_host::<Heap>().expect("a blob").0
    }
    pub fn new() -> Result<Blob, JsValue> {
        Ok(JsValue::host(Heap(Vec::new())).into())
    }
    pub fn new_with_blob_sequence(parts: &JsValue) -> Result<Blob, JsValue> {
        let mut all = Vec::new();
        for p in parts.unchecked_ref::<Array>().iter() {
            match p.dyn_ref::<Uint8Array>() {
                Some(bytes) => all.extend(bytes.to_vec()),
                None => all.extend(p.unchecked_ref::<Blob>().bytes()),
            }
        }
        Ok(JsValue::host(Heap(all)).into())
    }
    pub fn new_with_str_sequence_and_options(
        parts: &JsValue,
        _: &BlobPropertyBag,
    ) -> Result<Blob, JsValue> {
        let texts = parts
            .unchecked_ref::<Array>()
            .iter()
            .filter_map(|p| p.as_string());
        let all: String = texts.collect();
        Ok(JsValue::host(Heap(all.into_bytes())).into())
    }
    pub fn size(&self) -> f64 {
        self.bytes().len() as f64
    }
    pub fn slice_with_f64_and_f64(&self, from: f64, to: f64) -> Result<Blob, JsValue> {
        let to = (to as usize).min(self.bytes().len());
        let part = &self.bytes()[(from as usize).min(to)..to];
        Ok(JsValue::host(Heap(part.to_vec())).into())
    }
}
/// What kind of bytes they are. Only a browser wants to know.
pub struct BlobPropertyBag;
impl BlobPropertyBag {
    #[allow(clippy::new_without_default)]
    pub fn new() -> BlobPropertyBag {
        BlobPropertyBag
    }
    pub fn set_type(&self, _: &str) {}
}
pub struct FileReaderSync;
impl FileReaderSync {
    pub fn new() -> Result<FileReaderSync, JsValue> {
        Ok(FileReaderSync)
    }
    pub fn read_as_array_buffer(&self, b: &Blob) -> Result<ArrayBuffer, JsValue> {
        Ok(buffer_of(b.bytes().to_vec()).into())
    }
}
