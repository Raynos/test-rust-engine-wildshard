//! Zones' files on the player's disk, in the browser's own store for this address: one file of a
//! fixed size for all of them, as `shelf` lays it out. Pieces lie there packed, as they came.
//!
//! The first loading worker has the [`Keeper`], and only that writes. Every worker reads for
//! itself, with a [`Reader`], from the places that the keeper names. Whoever reads looks at the
//! checksum, so a wrong place costs a download and never a wrong page.
//!
//! Where the disk can't be used, or while another page uses it, the last few pieces stay in memory.

use std::cell::{Cell, RefCell};
use std::collections::{HashMap, VecDeque};
use std::rc::Rc;

use gpu::js::message;
use wasm_bindgen_futures::JsFuture;

use crate::pieces::Pieces;
use crate::shelf::{HEAD, Id, Leaving, Shelf};
use crate::steps::sleep;
use crate::store::{self, Disk, Hash, open_in};
use crate::zone::Body;

/// The store holds the whole files of all zones of the world, but never more than this. Once ten zones
/// together are under 240 MB, this becomes 250 MB (docs/architecture.md, seats).
pub const MOST: u64 = 1_000_000_000;
/// What is emptied at once. Moving on what stays of it takes a few milliseconds.
const BLOCK: u32 = 4 << 20;
/// Fewer blocks aren't worth it, and so much of what the browser allows is left free.
const LEAST: u64 = 10;
const LEAVE_FREE: u64 = 50 << 20;
/// Bytes of packed pieces that a worker keeps in memory where they aren't on disk.
const IN_MEMORY: usize = 16 << 20;

const FOLDER: &str = "shelf";
const FILE: &str = "pieces";
/// Whoever has this file open is the one that writes. A page that is just closing may still.
const TURN: &str = "turn";
const TURN_TRIES: usize = 10;

/// Numbers of pieces that aren't in a file's own list: its front and its tables, cut into parts.
pub const FRONT: u32 = 1 << 31;
pub const TABLES: u32 = FRONT | 1 << 30;
const PART: usize = 256 << 10;

/// `bytes` in parts that say themselves whether they are right.
pub fn sealed(first: u32, bytes: &[u8]) -> Vec<(u32, Vec<u8>)> {
    let count = bytes.len().div_ceil(PART) as u32;
    let part = |(i, part): (u32, &[u8])| {
        let mut out = vec![0; 16];
        out.extend(count.to_le_bytes());
        out.extend((first | i).to_le_bytes());
        out.extend(part);
        let sum = format::hash16(&out[16..]);
        out[..16].copy_from_slice(&sum);
        (first | i, out)
    };
    (0..).zip(bytes.chunks(PART)).map(part).collect()
}

/// Puts `sealed` parts together again. None if one is missing or wrong.
pub fn unsealed(first: u32, part: impl Fn(u32) -> Option<Vec<u8>>) -> Option<Vec<u8>> {
    let (mut all, mut count, mut i) = (Vec::new(), 1, 0);
    while i < count {
        let bytes = part(first | i)?;
        let (sum, body) = bytes.split_first_chunk::<16>()?;
        let (n, rest) = body.split_first_chunk::<4>()?;
        let (number, rest) = rest.split_first_chunk::<4>()?;
        if format::hash16(body) != *sum || u32::from_le_bytes(*number) != first | i {
            return None;
        }
        count = u32::from_le_bytes(*n);
        all.extend(rest);
        i += 1;
    }
    Some(all)
}

pub struct Keeper {
    shelf: Shelf,
    disk: Disk,
    _turn: Disk,
    /// Pieces that lie one after another, on their way to the disk: from which byte.
    waiting: (u64, Vec<u8>),
    /// Nothing more can be written.
    full: bool,
}

impl Keeper {
    /// Also says how many bytes it has, if that is less than it wanted.
    /// `files`: bytes of all zones' files. `moving`: old files come first (`moved.rs`), and until
    /// they are gone the store is only as long as what is in it. Then call `is_moved`.
    pub async fn open(
        zones: &[Hash],
        files: u64,
        moving: bool,
    ) -> Result<(Keeper, Option<u64>), String> {
        // Tables, what stays empty at the ends of the blocks, and the blocks that are always free.
        let most = (files / 100 * 108 + 8 * BLOCK as u64).min(MOST);
        let room = store::room().await.unwrap_or(most + LEAVE_FREE);
        let bytes = room.saturating_sub(LEAVE_FREE).min(most);
        if bytes < LEAST * BLOCK as u64 {
            return Err("there is too little room on disk".into());
        }
        let mut tries = 0;
        let turn = loop {
            match open_in(FOLDER, TURN, "readwrite").await {
                Ok(turn) => break turn,
                Err(e) if tries == TURN_TRIES => return Err(message(&e)),
                Err(_) => tries += 1,
            }
            let _ = JsFuture::from(sleep(100)).await;
        };
        let disk = open_in(FOLDER, FILE, "readwrite-unsafe").await;
        let disk = disk.map_err(|e| message(&e))?;
        let mut shelf = Shelf::new(bytes, BLOCK, zones);
        let grows = moving && disk.size() < shelf.size();
        if disk.size() != shelf.size() && !grows && !disk.cut(shelf.size()) {
            return Err("the disk is full".into());
        }
        for b in 0..shelf.blocks() {
            let (start, mut head) = (shelf.start(b), vec![0; HEAD]);
            if disk.read(start, &mut head).is_err() {
                continue;
            }
            shelf.take(b, &head, |size| {
                let mut list = vec![0; size];
                let at = start + BLOCK as u64 - size as u64;
                disk.read(at, &mut list).ok().map(|()| list)
            });
        }
        shelf.go_on();
        let keeper = Keeper {
            shelf,
            disk,
            _turn: turn,
            waiting: (0, Vec::new()),
            full: false,
        };
        Ok((keeper, (bytes < most).then_some(bytes)))
    }

    /// Bytes for what is loaded ahead: fronts and tables stay, two blocks are empty, and a little
    /// is lost at the end of each. None if nothing can be written.
    pub fn room(&self) -> u64 {
        if self.full {
            return 0;
        }
        let stays = self.shelf.all().filter(|(id, _)| id.1 >= FRONT);
        let stays: u64 = stays
            .filter_map(|(id, _)| Some(self.shelf.find(id)?.1 as u64))
            .sum();
        self.shelf.size().saturating_sub(2 * BLOCK as u64 + stays) / 100 * 96
    }
    /// Its full length, before anybody else opens it.
    pub fn is_moved(&mut self) {
        self.full |= self.disk.size() < self.shelf.size() && !self.disk.cut(self.shelf.size());
    }
    /// Bytes the file has now.
    pub fn length(&self) -> u64 {
        self.disk.size()
    }
    /// More can be put without anything having to go.
    pub fn has_free(&self) -> bool {
        !self.full && !self.shelf.is_short()
    }
    pub fn find(&self, id: Id) -> Option<u64> {
        self.shelf.find(id).map(|f| f.0)
    }
    pub fn forget(&mut self, id: Id) {
        self.shelf.forget(id);
    }
    pub fn read(&self, at: u64, out: &mut [u8]) -> bool {
        self.disk.read(at, out).is_ok()
    }
    /// Number, place and length of all that is here of a zone.
    pub fn of(&self, zone: u32) -> Vec<(u32, u64, u32)> {
        let all = self.shelf.all().filter(|(id, _)| id.0 == zone);
        let len = |id| self.shelf.find(id).map_or(0, |f| f.1);
        all.map(|(id, at)| (id.1, at, len(id))).collect()
    }

    /// Keeps a piece. Returns its place, which holds if the next `flush` says so.
    pub fn put(&mut self, id: Id, bytes: &[u8]) -> Option<u64> {
        if self.full {
            return None;
        }
        let at = self.shelf.put(id, bytes.len() as u32)?;
        self.write(at, bytes);
        Some(at)
    }

    fn write(&mut self, at: u64, bytes: &[u8]) {
        if self.waiting.0 + self.waiting.1.len() as u64 != at {
            self.flush();
            self.waiting.0 = at;
        }
        self.waiting.1.extend_from_slice(bytes);
    }

    /// Writes what `put` was given since the last time. If that fails, none of it is there, and
    /// nothing more is written.
    pub fn flush(&mut self) -> bool {
        if !self.waiting.1.is_empty() {
            self.full |= !self.disk.write(self.waiting.0, &self.waiting.1);
            self.waiting.0 += self.waiting.1.len() as u64;
            self.waiting.1.clear();
        }
        !self.full
    }

    /// Empties a block if there are too few empty ones. What stays of it has moved on then.
    pub fn make_room(&mut self, worth: impl Fn(Id) -> f32) -> Option<Leaving> {
        if !self.shelf.is_short() || !self.flush() {
            return None;
        }
        let leaving = self.shelf.leave(worth)?;
        let mut bytes = Vec::new();
        for m in &leaving.moves {
            bytes.resize(m.len as usize, 0);
            if self.disk.read(m.from, &mut bytes).is_ok() {
                self.write(m.to, &bytes);
            }
        }
        self.flush();
        Some(leaving)
    }

    pub fn rested(&mut self, block: usize) {
        self.shelf.rested(block);
    }

    /// Writes down what is there, for the next visit.
    pub fn save(&mut self) {
        if !self.flush() {
            return;
        }
        for (start, head, end, list) in self.shelf.unsaved() {
            self.full |= !self.disk.write(end, &list) || !self.disk.write(start, &head);
        }
        self.disk.flush();
    }
}

/// Reads for all zones of one worker.
#[derive(Default)]
pub struct Reader {
    disk: RefCell<Option<Disk>>,
    /// Pieces that aren't on disk, the oldest first.
    memory: RefCell<VecDeque<(Id, Vec<u8>)>>,
}

impl Reader {
    /// Only once the keeper has given the file its size: every handle that sees a file grow tells
    /// the browser so, and that adds them all up.
    pub async fn open(&self) {
        let disk = open_in(FOLDER, FILE, "readwrite-unsafe").await.ok();
        *self.disk.borrow_mut() = disk;
    }

    fn read(&self, at: u64, out: &mut [u8]) -> Result<(), String> {
        let disk = self.disk.borrow();
        disk.as_ref().ok_or("the disk can't be read")?.read(at, out)
    }
    pub fn has_disk(&self) -> bool {
        self.disk.borrow().is_some()
    }
    /// So many bytes of the disk.
    pub fn part(&self, at: u64, len: u32) -> Option<Vec<u8>> {
        let mut bytes = vec![0; len as usize];
        self.read(at, &mut bytes).ok().map(|()| bytes)
    }

    /// Keeps a piece in memory. Returns those that had to go.
    pub fn remember(&self, id: Id, bytes: Vec<u8>) -> Vec<Id> {
        let mut memory = self.memory.borrow_mut();
        memory.push_back((id, bytes));
        let mut held: usize = memory.iter().map(|m| m.1.len()).sum();
        let mut gone = Vec::new();
        while held > IN_MEMORY && memory.len() > 1 {
            if let Some((id, bytes)) = memory.pop_front() {
                held -= bytes.len();
                gone.push(id);
            }
        }
        gone
    }

    fn recall(&self, id: Id, out: &mut [u8]) -> bool {
        let memory = self.memory.borrow();
        let found = memory.iter().find(|m| m.0 == id && m.1.len() == out.len());
        if let Some((_, bytes)) = found {
            out.copy_from_slice(bytes);
        }
        found.is_some()
    }
}

/// One zone's file: what is there of it, for its `Zone`.
pub struct Kept {
    zone: u32,
    reader: Rc<Reader>,
    pub pieces: Pieces,
    size: u64,
    /// Everything before the pieces, while the zone is being opened.
    front: RefCell<Vec<u8>>,
    /// By piece: its place on disk.
    places: RefCell<HashMap<u32, u64>>,
    /// The piece that was read last.
    last: Cell<Option<usize>>,
}

impl Kept {
    pub fn new(zone: usize, reader: Rc<Reader>, pieces: Pieces, size: u64, front: &[u8]) -> Kept {
        Kept {
            zone: zone as u32,
            reader,
            pieces,
            size,
            front: RefCell::new(front.to_vec()),
            places: RefCell::default(),
            last: Cell::new(None),
        }
    }

    /// The zone is open and has its own copy of the front.
    pub fn is_open(&self) {
        *self.front.borrow_mut() = Vec::new();
    }

    /// The file up to its pieces. Empty once the zone is open.
    pub fn front(&self) -> Vec<u8> {
        self.front.borrow().clone()
    }

    pub fn has(&self, piece: usize) -> bool {
        let id = (self.zone, piece as u32);
        let memory = || self.reader.memory.borrow().iter().any(|m| m.0 == id);
        self.places.borrow().contains_key(&(piece as u32)) || memory()
    }

    /// The keeper says where a piece lies. None: nowhere any more.
    pub fn place(&self, piece: u32, at: Option<u64>) {
        let mut places = self.places.borrow_mut();
        match at {
            Some(at) => places.insert(piece, at),
            None => places.remove(&piece),
        };
    }

    /// A new question begins: a fault that comes without reading is no piece's.
    pub fn nothing_read(&self) {
        self.last.set(None);
    }

    /// What was read last is wrong. Returns the piece, and where it should have been on disk.
    pub fn was_wrong(&self) -> Option<(usize, Option<u64>)> {
        let piece = self.last.take()?;
        let id = (self.zone, piece as u32);
        self.reader.memory.borrow_mut().retain(|m| m.0 != id);
        Some((piece, self.places.borrow_mut().remove(&(piece as u32))))
    }
}

impl Body for Rc<Kept> {
    fn is_whole(&self) -> bool {
        false
    }
    fn size(&self) -> u64 {
        self.size
    }
    fn read(&self, at: u64, out: &mut [u8]) -> Result<(), String> {
        let front = self.front.borrow();
        if let Some(part) = front.get(at as usize..at as usize + out.len()) {
            out.copy_from_slice(part);
            return Ok(());
        }
        let piece = self.pieces.at(at).ok_or("no piece begins there")?;
        self.last.set(Some(piece));
        if self.reader.recall((self.zone, piece as u32), out) {
            return Ok(());
        }
        let place = self.places.borrow().get(&(piece as u32)).copied();
        let place = place.ok_or("a piece of the file isn't here")?;
        self.reader.read(place, out)
    }
}
