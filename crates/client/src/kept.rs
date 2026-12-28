//! Zones' files on the player's disk, in the browser's own store for this address: one file of a
//! fixed size for all of them, as `shelf` lays it out. Pieces lie there packed, as they came.
//!
//! The first loading worker has the [`Keeper`], and only that writes. Every worker reads for
//! itself, with a [`Reader`], from the places that the keeper names. Whoever reads looks at the
//! checksum, so a wrong place costs a download and never a wrong page.
//!
//! Where the disk can't be used, or while another page uses it, the keeper has a small store of the same
//! kind in its memory. No other worker can read there, so they get bytes, as from a disk that they can't read.

use std::cell::{Cell, RefCell};
use std::rc::Rc;

use gpu::js::message;
use js_sys::Array;
use wasm_bindgen_futures::JsFuture;

use crate::desk::Desk;
use crate::pieces::Pieces;
use crate::places::Places;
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
/// Bytes of packed pieces that a worker keeps in memory where it can't read the disk. In Safari's engine only
/// one worker can. See `desk`.
const IN_MEMORY: usize = 16 << 20;
/// So many of them may be for open questions. The rest is for what comes back soon.
const FOR_OPEN: usize = 12 << 20;
/// Bytes that the keeper has in memory where there is no disk, for all workers. Until 2026-12-23 each worker
/// had only its own few MB, and without a disk Safari's engine downloaded 925 MB of a world of 470.
const FOR_ALL: u64 = 64 << 20;

const FOLDER: &str = "shelf";
const FILE: &str = "pieces";
/// Whoever has this file open is the one that writes. A page that is just closing may still.
const TURN: &str = "turn";
const TURN_TRIES: usize = 10;

/// Numbers of pieces that aren't in a file's own list: its front and its tables, cut into parts.
pub const FRONT: u32 = 1 << 31;
pub const TABLES: u32 = FRONT | 1 << 30;
const PART: usize = 256 << 10;
/// Before each part: its checksum, how many there are, and its number.
const HEAD_OF_PART: usize = 24;
/// Bytes at once that a block's copy takes, see `Keeper::copy_block`.
const COPIED: usize = 1 << 20;

/// `bytes` in parts that say themselves whether they are right, one after the other.
pub fn sealed(first: u32, bytes: &[u8]) -> impl Iterator<Item = (u32, Vec<u8>)> {
    sealed_from(first, bytes.len(), |at, out| out.copy_from_slice(&bytes[at..at + out.len()]))
}

/// The same for `len` bytes that `read` hands over from anywhere.
pub fn sealed_from(first: u32, len: usize, read: impl Fn(usize, &mut [u8])) -> impl Iterator<Item = (u32, Vec<u8>)> {
    let count = len.div_ceil(PART) as u32;
    (0..count).map(move |i| {
        let at = i as usize * PART;
        let mut out = vec![0; HEAD_OF_PART + PART.min(len - at)];
        out[16..20].copy_from_slice(&count.to_le_bytes());
        out[20..24].copy_from_slice(&(first | i).to_le_bytes());
        read(at, &mut out[HEAD_OF_PART..]);
        let sum = format::hash16(&out[16..]);
        out[..16].copy_from_slice(&sum);
        (first | i, out)
    })
}

/// Puts `sealed` parts together again: hands each to `put`, with the room that all take at most and with where it begins.
/// Returns how many bytes they are, or nothing if one is missing or wrong.
pub fn unsealed(first: u32, part: impl Fn(u32) -> Option<Vec<u8>>, mut put: impl FnMut(usize, usize, &[u8])) -> Option<usize> {
    let (mut len, mut count, mut i) = (0, 1, 0);
    while i < count {
        let bytes = part(first | i)?;
        let (sum, body) = bytes.split_first_chunk::<16>()?;
        let (n, rest) = body.split_first_chunk::<4>()?;
        let (number, rest) = rest.split_first_chunk::<4>()?;
        if format::hash16(body) != *sum || u32::from_le_bytes(*number) != first | i {
            return None;
        }
        count = u32::from_le_bytes(*n);
        if rest.len() > PART || len + rest.len() > count as usize * PART {
            return None;
        }
        put(count as usize * PART, len, rest);
        len += rest.len();
        i += 1;
    }
    Some(len)
}

/// Where the blocks lie.
enum Ground {
    /// The file, and the one that says whose turn it is. That only has to stay open.
    Disk(Disk, #[allow(dead_code)] Disk, Option<Twin>),
    /// Each block takes its memory when something is first written there.
    Memory(Vec<Vec<u8>>),
}

/// The files that the next visit finds. The browser may delete the store while a page has it open. What is open can
/// still be read and written until the page ends, in every worker. So nothing changes for them, and all goes here too.
pub struct Twin {
    disk: Disk,
    #[allow(dead_code)]
    turn: Disk,
    /// Of the blocks before this one, what was there before is here.
    next: usize,
}

impl Ground {
    /// The block in memory that holds this byte, and which of its bytes that is.
    fn within(at: u64) -> (usize, usize) {
        let block = BLOCK as u64;
        ((at / block) as usize, (at % block) as usize)
    }

    fn read(&self, at: u64, out: &mut [u8]) -> bool {
        let blocks = match self {
            Ground::Disk(disk, ..) => return disk.read(at, out).is_ok(),
            Ground::Memory(blocks) => blocks,
        };
        let (block, from) = Ground::within(at);
        let block = blocks.get(block).and_then(|b| b.get(from..));
        let bytes = block.and_then(|b| b.get(..out.len()));
        if let Some(bytes) = bytes {
            out.copy_from_slice(bytes);
        }
        bytes.is_some()
    }

    fn write(&mut self, at: u64, bytes: &[u8]) -> bool {
        let blocks = match self {
            Ground::Disk(disk, _, twin) => {
                // One with a hole is no use. The next visit then loads what it lacks.
                twin.take_if(|t| !t.disk.write(at, bytes));
                return disk.write(at, bytes);
            }
            Ground::Memory(blocks) => blocks,
        };
        let (block, from) = Ground::within(at);
        let Some(block) = blocks.get_mut(block) else {
            return false;
        };
        if block.is_empty() {
            if block.try_reserve_exact(BLOCK as usize).is_err() {
                return false;
            }
            block.resize(BLOCK as usize, 0);
        }
        let to = block.get_mut(from..).and_then(|b| b.get_mut(..bytes.len()));
        to.map(|to| to.copy_from_slice(bytes)).is_some()
    }
}

pub struct Keeper {
    shelf: Shelf,
    ground: Ground,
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
        let (disk, turn) = Keeper::files().await?;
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
            ground: Ground::Disk(disk, turn, None),
            waiting: (0, Vec::new()),
            full: false,
        };
        Ok((keeper, (bytes < most).then_some(bytes)))
    }

    /// The file for the pieces, and the one that only one page can have open.
    async fn files() -> Result<(Disk, Disk), String> {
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
        Ok((disk.map_err(|e| message(&e))?, turn))
    }

    /// New files in place of those that the browser has deleted. If it hasn't, this page has the turn itself, and this
    /// fails.
    pub async fn twin() -> Result<Twin, String> {
        let (disk, turn) = Keeper::files().await?;
        Ok(Twin {
            disk,
            turn,
            next: 0,
        })
    }

    /// From now on all is written there too. What is here already comes with `copy_block`.
    pub fn take_twin(&mut self, new: Twin) -> Result<(), String> {
        let Ground::Disk(_, _, twin) = &mut self.ground else {
            return Err("there was no store".into());
        };
        if !new.disk.cut(self.shelf.size()) {
            return Err("the disk is full".into());
        }
        *twin = Some(new);
        Ok(())
    }

    pub fn has_twin(&self) -> bool {
        matches!(self.ground, Ground::Disk(_, _, Some(_)))
    }

    /// Copies the next block that has anything in it. False: there is none left, or no twin.
    pub fn copy_block(&mut self) -> bool {
        self.write_down();
        let Ground::Disk(disk, _, twin) = &mut self.ground else {
            return false;
        };
        let Some(t) = twin else { return false };
        let size = BLOCK as u64;
        let used = self.shelf.all().map(|(_, at)| (at / size) as usize);
        let Some(block) = used.filter(|&b| b >= t.next).min() else {
            t.disk.flush();
            return false;
        };
        let start = self.shelf.start(block);
        let mut bytes = vec![0; COPIED];
        let copied = (start..start + size).step_by(COPIED).all(|at| {
            disk.read(at, &mut bytes).is_ok() && t.disk.write(at, &bytes)
        });
        t.next = block + 1;
        if !copied {
            *twin = None;
        }
        copied
    }

    /// Without a disk. What it holds is gone with the page.
    pub fn in_memory(zones: &[Hash]) -> Keeper {
        let mut shelf = Shelf::new(FOR_ALL, BLOCK, zones);
        shelf.go_on();
        let blocks = vec![Vec::new(); shelf.blocks()];
        Keeper {
            shelf,
            ground: Ground::Memory(blocks),
            waiting: (0, Vec::new()),
            full: false,
        }
    }

    pub fn is_on_disk(&self) -> bool {
        matches!(self.ground, Ground::Disk(..))
    }

    /// Bytes for what is loaded ahead: fronts and tables stay, two blocks are empty, and a little
    /// is lost at the end of each. None if nothing can be written, and none in memory: that is only for what
    /// somebody has asked for.
    pub fn room(&self) -> u64 {
        if self.full || !self.is_on_disk() {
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
        if let Ground::Disk(disk, ..) = &self.ground {
            self.full |= disk.size() < self.shelf.size() && !disk.cut(self.shelf.size());
        }
    }
    /// Bytes the file has now.
    pub fn length(&self) -> u64 {
        match &self.ground {
            Ground::Disk(disk, ..) => disk.size(),
            Ground::Memory(_) => 0,
        }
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
        self.ground.read(at, out)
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
        if self.shelf.begins(at) {
            self.flush();
            self.waiting = (at - HEAD as u64, vec![0; HEAD]);
        }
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
            self.full |= !self.ground.write(self.waiting.0, &self.waiting.1);
            self.waiting.0 += self.waiting.1.len() as u64;
            self.waiting.1.clear();
        }
        !self.full
    }

    /// Empties a block if there are too few empty ones. What stays of it has moved on then.
    /// Without `worth` only one that holds much of zones that this world doesn't have.
    pub fn make_room(&mut self, worth: Option<impl Fn(Id) -> f32>) -> Option<Leaving> {
        if !self.shelf.is_short() || !self.flush() {
            return None;
        }
        let leaving = match worth {
            Some(worth) => self.shelf.leave(worth),
            None => self.shelf.leave_old(),
        }?;
        let mut bytes = Vec::new();
        for m in &leaving.moves {
            bytes.resize(m.len as usize, 0);
            if self.ground.read(m.from, &mut bytes) {
                self.write(m.to, &bytes);
            }
        }
        self.flush();
        Some(leaving)
    }

    pub fn rested(&mut self, block: usize) {
        self.shelf.rested(block);
    }

    /// Writes down what is there, for the next visit. It finds that also if this page ends right afterwards. Only a
    /// computer that goes out needs `save`.
    pub fn write_down(&mut self) {
        if !self.flush() || !self.is_on_disk() {
            return;
        }
        let ground = &mut self.ground;
        for (start, head, end, list) in self.shelf.unsaved() {
            self.full |= !ground.write(end, &list) || !ground.write(start, &head);
        }
    }

    pub fn save(&mut self) {
        self.write_down();
        if let Ground::Disk(disk, _, twin) = &self.ground {
            disk.flush();
            if let Some(t) = twin {
                t.disk.flush();
            }
        }
    }

    /// There is a disk, and it takes more as soon as a block is free.
    pub fn takes_more(&self) -> bool {
        !self.full && self.is_on_disk()
    }
}

/// Reads for all zones of one worker.
pub struct Reader {
    disk: RefCell<Option<Disk>>,
    /// Pieces that aren't on disk, and the questions that they are for.
    pub desk: RefCell<Desk<Array>>,
    /// Pieces came as bytes although this worker can read the disk: it is full.
    by_hand: Cell<bool>,
}

impl Default for Reader {
    fn default() -> Reader {
        Reader {
            disk: RefCell::default(),
            desk: RefCell::new(Desk::new(FOR_OPEN)),
            by_hand: Cell::default(),
        }
    }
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
    /// What questions take has to lie in memory.
    pub fn needs_memory(&self) -> bool {
        !self.has_disk() || self.by_hand.get()
    }
    pub fn comes_by_hand(&self) {
        self.by_hand.set(true);
    }
    /// So many bytes of the disk.
    pub fn part(&self, at: u64, len: u32) -> Option<Vec<u8>> {
        let mut bytes = vec![0; len as usize];
        self.read(at, &mut bytes).ok().map(|()| bytes)
    }

    /// Keeps a piece in memory. Returns those that had to go.
    pub fn remember(&self, id: Id, bytes: Vec<u8>) -> Vec<Id> {
        let memory = &mut self.desk.borrow_mut().memory;
        memory.put(id, bytes);
        memory.trim(IN_MEMORY)
    }

    /// Fills `out` from a piece in memory, from its byte `inside` on.
    fn recall(&self, id: Id, inside: u64, out: &mut [u8]) -> bool {
        let desk = self.desk.borrow();
        let found = desk.memory.get(id);
        let bytes = found.and_then(|m| m.get(inside as usize..)?.get(..out.len()));
        if let Some(bytes) = bytes {
            out.copy_from_slice(bytes);
        }
        bytes.is_some()
    }
}

/// One zone's file: what is there of it, for its `Zone`.
pub struct Kept {
    zone: u32,
    reader: Rc<Reader>,
    pub pieces: Pieces,
    size: u64,
    places: RefCell<Places>,
    /// The piece that was read last.
    last: Cell<Option<usize>>,
}

impl Kept {
    pub fn new(zone: usize, reader: Rc<Reader>, pieces: Pieces, size: u64) -> Kept {
        Kept {
            zone: zone as u32,
            reader,
            pieces,
            size,
            places: RefCell::new(Places::new(zone as u32)),
            last: Cell::new(None),
        }
    }

    pub fn has(&self, piece: usize) -> bool {
        let memory = &self.reader.desk.borrow().memory;
        self.places.borrow().has(piece as u32, memory)
    }

    /// The keeper says where a piece lies. None: nowhere any more.
    pub fn place(&self, piece: u32, at: Option<u64>) {
        let can_read = self.reader.has_disk();
        self.places.borrow_mut().told(piece, at, can_read);
    }

    /// A new question begins: a fault that comes without reading is no piece's.
    pub fn nothing_read(&self) {
        self.last.set(None);
    }

    /// The piece that was read last.
    pub fn last_read(&self) -> Option<usize> {
        self.last.take()
    }

    /// A piece is wrong. Returns where it should have been on disk.
    pub fn forget(&self, piece: usize) -> Option<u64> {
        let memory = &mut self.reader.desk.borrow_mut().memory;
        self.places.borrow_mut().forget(piece as u32, memory)
    }
}

impl Body for Rc<Kept> {
    fn size(&self) -> u64 {
        self.size
    }
    fn read(&self, at: u64, out: &mut [u8]) -> Result<(), String> {
        let (piece, inside) = self.pieces.at(at, out.len()).ok_or("no piece holds that")?;
        self.last.set(Some(piece));
        if self.reader.recall((self.zone, piece as u32), inside, out) {
            return Ok(());
        }
        let place = self.places.borrow().get(piece as u32);
        let place = place.ok_or("a piece of the file isn't here")?;
        self.reader.read(place + inside, out)
    }
}
