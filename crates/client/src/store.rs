//! Zone files on disk, in the browser's own store for this address.
//!
//! A file goes there straight from the network and is read a segment at a time, so it's never in
//! memory as a whole. Its name is the hash that the world file asks for: what is there is right,
//! and the next visit needs no download. Without that store a whole file isn't loaded at all: a
//! phone would die of it. Only a zone that no world file vouches for, for tests, goes into a blob.

use std::cell::Cell;

use gpu::js::{get, message, obj};
use js_sys::{Array, AsyncIterator, Promise, Uint8Array};
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::{JsFuture, spawn_local};
use web_sys::{
    Blob, FileReaderSync, FileSystemDirectoryHandle, FileSystemFileHandle,
    FileSystemGetFileOptions, FileSystemReadWriteOptions, FileSystemSyncAccessHandle,
    StorageManager,
};

use crate::loader::Sink;
use crate::steps::{let_go, within};
use crate::zone::{Body, check_all, front_len};

const FOLDER: &str = "zones";
/// Parts of a download are put into the blob once they are this large together.
const PART: u64 = 8 << 20;
/// The loading screen knows these words.
const NO_DISK: &str = "the browser gives this page no room on disk for whole zone files";

/// The disk has this long for each answer. After that this loader goes on without it.
const PATIENCE_MS: i32 = 8_000;

thread_local! {
    static GIVEN_UP: Cell<bool> = const { Cell::new(false) };
}

/// Waits for the disk, but not for ever.
async fn ask(p: &Promise, what: &str) -> Result<JsValue, JsValue> {
    if GIVEN_UP.get() {
        return Err("the disk didn't answer before".into());
    }
    within(p, PATIENCE_MS).await?.ok_or_else(|| {
        GIVEN_UP.set(true);
        format!("{what} took more than {} s", PATIENCE_MS / 1000).into()
    })
}

pub type Hash = [u8; 32];

pub fn file_name(hash: &Hash) -> String {
    hash[..16].iter().map(|b| format!("{b:02x}")).collect()
}

async fn folder(name: &str) -> Result<FileSystemDirectoryHandle, JsValue> {
    let navigator = get(&js_sys::global(), "navigator");
    let storage: StorageManager = get(&navigator, "storage").dyn_into()?;
    let top = ask(&storage.get_directory(), "opening the disk").await?;
    let top: FileSystemDirectoryHandle = top.unchecked_into();
    let how = web_sys::FileSystemGetDirectoryOptions::new();
    how.set_create(true);
    let folder = top.get_directory_handle_with_options(name, &how);
    Ok(ask(&folder, "opening the folder").await?.unchecked_into())
}

/// `mode`: `read-only` lets other pages read the file too, `readwrite` keeps them out, and with
/// `readwrite-unsafe` several may write it.
pub async fn open(name: &str, mode: &str) -> Result<Disk, JsValue> {
    open_in(FOLDER, name, mode).await
}

pub async fn open_in(place: &str, name: &str, mode: &str) -> Result<Disk, JsValue> {
    let how = FileSystemGetFileOptions::new();
    how.set_create(mode != "read-only");
    let file = folder(place)
        .await?
        .get_file_handle_with_options(name, &how);
    let file = ask(&file, "finding the file").await?;
    let file: FileSystemFileHandle = file.unchecked_into();
    let how = obj(&[("mode", mode.into())]);
    let handle = file.create_sync_access_handle_with_options(how.unchecked_ref());
    let handle: Promise = handle.unchecked_into();
    let opened = ask(&handle, "opening the file").await;
    if opened.is_err() {
        // It may still open later, and would keep everybody else out.
        spawn_local(async move {
            if let Ok(late) = JsFuture::from(handle).await {
                late.unchecked_into::<FileSystemSyncAccessHandle>().close();
            }
        });
    }
    Ok(Disk {
        handle: opened?.unchecked_into(),
        name: name.into(),
    })
}

/// An open file. Closed when dropped.
pub struct Disk {
    handle: FileSystemSyncAccessHandle,
    name: String,
}

impl Drop for Disk {
    fn drop(&mut self) {
        self.handle.close();
    }
}

impl Disk {
    fn at(at: u64) -> FileSystemReadWriteOptions {
        let o = FileSystemReadWriteOptions::new();
        o.set_at(at as f64);
        o
    }

    pub fn write(&self, at: u64, bytes: &[u8]) -> bool {
        let wrote = self
            .handle
            .write_with_u8_array_and_options(bytes, &Self::at(at));
        wrote.is_ok_and(|n| n as usize == bytes.len())
    }

    /// Makes the file so long. What is new in it takes no room until it is written.
    pub fn cut(&self, size: u64) -> bool {
        self.handle.truncate_with_f64(size as f64).is_ok()
    }

    pub fn flush(&self) -> bool {
        self.handle.flush().is_ok()
    }

    /// Whether the file is as long as it should be, and its tables are right.
    pub fn whole(&self) -> bool {
        // The file's own header knows how long it has to be.
        let mut len = [0; 8];
        let at = std::mem::offset_of!(format::Header, file_len) as u64;
        self.read(at, &mut len).is_ok()
            && u64::from_le_bytes(len) == self.size()
            && front_len(self).is_ok()
    }
}

impl Body for Disk {
    fn size(&self) -> u64 {
        self.handle.get_size().unwrap_or(0.0) as u64
    }
    fn read(&self, at: u64, out: &mut [u8]) -> Result<(), String> {
        let read = self
            .handle
            .read_with_u8_array_and_options(out, &Self::at(at));
        match read {
            Ok(n) if n as usize == out.len() => Ok(()),
            Ok(_) => Err("the file on disk ends too early".into()),
            Err(e) => Err(format!("reading from disk: {}", message(&e))),
        }
    }
    fn is_broken(&self) {
        // A closed file reads as nothing, and the next visit loads it again.
        self.handle.close();
        let name = self.name.clone();
        spawn_local(async move { drop(remove(&name).await) });
    }
}

struct InBlob {
    blob: Blob,
    reader: FileReaderSync,
}

impl Body for InBlob {
    fn size(&self) -> u64 {
        self.blob.size() as u64
    }
    fn read(&self, at: u64, out: &mut [u8]) -> Result<(), String> {
        // In pieces: Safari refuses to read more than about 100 MB of a blob at once.
        let mut at = at as f64;
        for out in out.chunks_mut(PART as usize) {
            let end = at + out.len() as f64;
            let part = self.blob.slice_with_f64_and_f64(at, end);
            let bytes = part.and_then(|p| self.reader.read_as_array_buffer(&p));
            let bytes = bytes.map_err(|e| message(&e))?;
            let bytes = Uint8Array::new(&bytes);
            if bytes.length() as usize != out.len() {
                return Err("the file ends too early".into());
            }
            bytes.copy_to(out);
            at = end;
        }
        Ok(())
    }
}

/// The file, if all of it is on disk.
pub async fn find(hash: Option<&Hash>) -> Option<Box<dyn Body>> {
    let disk = open(&file_name(hash?), "read-only").await.ok()?;
    disk.whole().then(|| Box::new(disk) as Box<dyn Body>)
}

/// Bytes that this address may take on disk in all, if the browser says so.
pub async fn room() -> Option<u64> {
    let navigator = get(&js_sys::global(), "navigator");
    let storage: StorageManager = get(&navigator, "storage").dyn_into().ok()?;
    let said = within(&storage.estimate().ok()?, PATIENCE_MS)
        .await
        .ok()??;
    get(&said, "quota").as_f64().map(|q| q as u64)
}

pub async fn remove(name: &str) -> Result<(), JsValue> {
    ask(&folder(FOLDER).await?.remove_entry(name), "removing a file").await?;
    Ok(())
}

/// Takes whole files away: a world's pieces lie elsewhere now. One that a page has open stays, and
/// those in `but`, which are returned as far as they are here (for `moved.rs`).
pub async fn tidy(but: &[String]) -> Vec<String> {
    let Ok(folder) = folder(FOLDER).await else {
        return Vec::new();
    };
    let names: AsyncIterator = folder.keys().unchecked_into();
    let mut old = Vec::new();
    while let Ok(next) = names.next() {
        let Ok(next) = ask(&next, "listing the files").await else {
            break;
        };
        match get(&next, "value").as_string() {
            Some(name) => old.push(name),
            None => break,
        }
    }
    let (stay, go): (Vec<_>, Vec<_>) = old.into_iter().partition(|name| but.contains(name));
    for name in go {
        let _ = remove(&name).await;
    }
    stay
}

/// A file that is being downloaded.
pub struct Filling {
    /// A part of it was there from an earlier visit.
    resumed: bool,
    disk: Option<Disk>,
    blob: Blob,
    parts: Array,
    waiting: u64,
    len: u64,
}

impl Filling {
    /// Without a hash nobody could tell later which version it is, so then it isn't kept.
    pub async fn new(hash: Option<&Hash>) -> Result<Filling, String> {
        let disk = match hash {
            Some(h) => {
                let disk = open(&file_name(h), "readwrite").await;
                Some(disk.map_err(|e| format!("{NO_DISK}: {}", message(&e)))?)
            }
            None => None,
        };
        // An earlier visit may have broken off in the middle.
        let len = disk.as_ref().map_or(0, Body::size);
        Ok(Filling {
            resumed: len > 0,
            disk,
            blob: Blob::new().expect_throw("an empty blob"),
            parts: Array::new(),
            waiting: 0,
            len,
        })
    }

    fn gather(&mut self) -> Result<(), String> {
        self.parts.unshift(&self.blob);
        let all = Blob::new_with_blob_sequence(&self.parts);
        self.blob = all.map_err(|e| message(&e))?;
        (self.parts, self.waiting) = (Array::new(), 0);
        Ok(())
    }

    fn keep(&mut self, bytes: &Uint8Array) -> Result<(), String> {
        self.waiting += bytes.length() as u64;
        self.parts.push(bytes);
        if self.waiting >= PART {
            self.gather()?;
        }
        Ok(())
    }

    /// The whole file, open for reading. None if its parts don't fit together: start again.
    pub async fn done(mut self) -> Result<Option<Box<dyn Body>>, String> {
        if let Some(disk) = self.disk.take() {
            if self.resumed && check_all(&disk).is_err() {
                let name = disk.name.clone();
                drop(disk);
                remove(&name).await.map_err(|e| message(&e))?;
                return Ok(None);
            }
            let _ = disk.handle.flush();
            let name = disk.name.clone();
            drop(disk);
            // From now on other pages may read it too.
            let disk = open(&name, "read-only").await.map_err(|e| message(&e))?;
            return Ok(Some(Box::new(disk)));
        }
        self.gather()?;
        let reader = FileReaderSync::new().map_err(|e| message(&e))?;
        let blob = self.blob;
        let body = InBlob { blob, reader };
        let whole = !self.resumed || check_all(&body).is_ok();
        Ok(whole.then(|| Box::new(body) as Box<dyn Body>))
    }
}

impl Sink for Filling {
    fn size(&self) -> u64 {
        self.len
    }
    fn start_over(&mut self, _: Option<u64>) -> Result<(), String> {
        if let Some(disk) = &self.disk {
            disk.handle.truncate_with_u32(0).map_err(|e| message(&e))?;
        }
        self.blob = Blob::new().map_err(|e| message(&e))?;
        (self.parts, self.waiting, self.len) = (Array::new(), 0, 0);
        self.resumed = false;
        Ok(())
    }
    fn add(&mut self, bytes: &Uint8Array) -> Result<(), String> {
        let len = bytes.length();
        if let Some(disk) = &self.disk {
            let at = Disk::at(self.len);
            let wrote = disk.handle.write_with_js_u8_array_and_options(bytes, &at);
            if !wrote.is_ok_and(|n| n as u32 == len) {
                return Err(format!("{NO_DISK}: it is full"));
            }
            let_go(bytes);
        } else {
            self.keep(bytes)?;
        }
        self.len += len as u64;
        Ok(())
    }
}
