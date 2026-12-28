//! What the player's disk holds: packed pieces of all zones, in one file of a fixed size.
//!
//! The file is cut into **blocks**. New pieces are written one after another into the open block,
//! and whole blocks are emptied, never single pieces: so there are no holes to manage, nothing
//! grows, and the same few bytes aren't written over and over. Before a block is emptied, what is
//! still worth keeping in it moves on to the open one. Two blocks are always kept empty, so that a
//! new piece never waits for that.
//!
//! A block says itself what it holds, in a list that grows from its end. A page that dies loses at
//! most what the open block got since the list was last written. The pieces have checksums of
//! their own, which are looked at whenever one is read, so a list that is a little old does no
//! harm either.
//!
//! After a release that changes every zone all blocks hold only what no zone here has any more. Such a block is free at once
//! when the store is opened: nobody on this page reads there yet, so nobody has to be asked. It stays on disk as it is until
//! something is written into it, and then its list goes first: [`Shelf::begins`]. So a page of the release before, which may
//! still be open or come back, finds each piece whole or doesn't find it.
//!
//! No browser code here: the fetcher does what this says.

use std::collections::HashMap;
use std::hash::{BuildHasherDefault, Hasher};

/// Bytes at a block's start: magic, turn, count of pieces, count of zones, checksum of the list.
pub const HEAD: usize = 64;
const MAGIC: [u8; 8] = *b"WSSHELF1";
/// Zone, number and length of a piece in the list.
const ENTRY: usize = 12;
/// A zone's hash in the list.
const NAME: usize = 16;

/// Zone and number of a piece.
pub type Id = (u32, u32);

/// Nobody chooses those numbers to do harm, and there are tens of thousands of them.
#[derive(Default)]
struct Quick(u64);

impl Hasher for Quick {
    fn write(&mut self, bytes: &[u8]) {
        bytes.iter().for_each(|&b| self.write_u32(b as u32));
    }
    fn write_u32(&mut self, n: u32) {
        self.0 = (self.0.rotate_left(29) ^ n as u64).wrapping_mul(0x9E37_79B9_7F4A_7C15);
    }
    fn finish(&self) -> u64 {
        self.0 ^ self.0 >> 32
    }
}

/// What the zones with these hashes are called in the store when their packs are cut into pieces of so many bytes at
/// most. Pieces go by their number, and with another size the same number is another piece.
pub fn names(hashes: &[[u8; 32]], packs: u32) -> Vec<[u8; 32]> {
    let mut names = hashes.to_vec();
    for name in &mut names {
        // Until release 37 it was the hash, with 64 KB.
        let differs = (packs ^ 64 << 10).to_le_bytes();
        name.iter_mut().zip(differs).for_each(|(n, d)| *n ^= d);
    }
    names
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct Entry {
    id: Id,
    /// From the block's start.
    at: u32,
    len: u32,
}

#[derive(Clone, Debug, Default)]
struct Block {
    /// Rises with each block that is begun. 0: empty.
    turn: u64,
    entries: Vec<Entry>,
    /// The zones in it, as its list numbers them.
    zones: Vec<u32>,
    /// The next free byte.
    end: u32,
    changed: bool,
    /// It was emptied, and somebody may still be reading there.
    resting: bool,
}

pub struct Shelf {
    block: u32,
    blocks: Vec<Block>,
    open: usize,
    turn: u64,
    /// Block and place in its list.
    places: HashMap<Id, (u32, u32), BuildHasherDefault<Quick>>,
    names: Vec<[u8; NAME]>,
    numbers: HashMap<[u8; NAME], u32>,
}

/// A piece that moves on: from which byte of the file, to which, how many.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Move {
    pub id: Id,
    pub from: u64,
    pub to: u64,
    pub len: u32,
}

/// What emptying a block means.
#[derive(Debug, Default, PartialEq)]
pub struct Leaving {
    pub block: usize,
    pub moves: Vec<Move>,
    /// Pieces that are on disk no more.
    pub gone: Vec<Id>,
}

impl Shelf {
    /// For so many bytes in all, and the zones with these hashes.
    pub fn new(bytes: u64, block: u32, zones: &[[u8; 32]]) -> Shelf {
        let count = (bytes / block as u64) as usize;
        let name = |z: &[u8; 32]| z.first_chunk().copied().unwrap_or_default();
        let names: Vec<[u8; NAME]> = zones.iter().map(name).collect();
        Shelf {
            block,
            blocks: vec![Block::default(); count],
            open: 0,
            turn: 0,
            places: HashMap::default(),
            numbers: names.iter().copied().zip(0..).collect(),
            names,
        }
    }

    pub fn blocks(&self) -> usize {
        self.blocks.len()
    }
    pub fn size(&self) -> u64 {
        self.blocks.len() as u64 * self.block as u64
    }
    pub fn start(&self, block: usize) -> u64 {
        block as u64 * self.block as u64
    }

    /// Takes a block of an earlier visit. `list` reads its last so many bytes.
    pub fn take(&mut self, block: usize, head: &[u8], list: impl FnOnce(usize) -> Option<Vec<u8>>) {
        let word = |i: usize| {
            head.get(i..i + 4)
                .map(|b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]))
        };
        let (Some(low), Some(high), Some(count), Some(zones)) =
            (word(8), word(12), word(16), word(20))
        else {
            return;
        };
        let size = count as usize * ENTRY + zones as usize * NAME;
        if !head.starts_with(&MAGIC) || size + HEAD > self.block as usize {
            return;
        }
        let Some(list) = list(size).filter(|l| l.len() == size) else {
            return;
        };
        if format::hash16(&list)[..] != head[24..40] {
            return;
        }
        let (entries, names) = list.split_at(count as usize * ENTRY);
        let known = |name: &[u8; NAME]| self.numbers.get(name).copied();
        let zones: Vec<Option<u32>> = names.as_chunks().0.iter().map(known).collect();
        let turn = low as u64 | (high as u64) << 32;
        let mut b = Block {
            turn,
            end: HEAD as u32,
            zones: zones.iter().flatten().copied().collect(),
            ..Block::default()
        };
        let mut strange = false;
        // The first piece stands last.
        for e in entries.rchunks_exact(ENTRY) {
            let n = |i: usize| u32::from_le_bytes([e[i], e[i + 1], e[i + 2], e[i + 3]]);
            let (zone, piece, len) = (n(0), n(4), n(8));
            let at = b.end;
            let Some(end) = at.checked_add(len).filter(|&e| e <= self.block) else {
                return;
            };
            b.end = end;
            let Some(zone) = zones.get(zone as usize).copied().flatten() else {
                strange = true; // of a zone that this world doesn't have
                continue;
            };
            b.entries.push(Entry {
                id: (zone, piece),
                at,
                len,
            });
        }
        self.turn = self.turn.max(turn);
        if strange && b.entries.is_empty() {
            return; // Free, and the next one that is begun may be this.
        }
        if strange {
            b.end = self.block; // Its list stays as it is, so nothing more may go in.
        }
        for (i, e) in b.entries.iter().enumerate() {
            // Where a piece is there twice, the newer one counts.
            let newer = self
                .places
                .get(&e.id)
                .is_none_or(|p| self.blocks[p.0 as usize].turn < turn);
            if newer {
                self.places.insert(e.id, (block as u32, i as u32));
            }
        }
        self.blocks[block] = b;
    }

    /// After all `take`s: goes on in the newest block.
    pub fn go_on(&mut self) {
        // The first one if all are empty, so that a new file grows from its start.
        let all = (0..self.blocks.len()).rev();
        let newest = all.max_by_key(|&i| self.blocks[i].turn);
        self.open = newest.unwrap_or(0);
        if self.blocks[self.open].turn == 0 {
            self.begin(self.open);
        }
    }

    fn begin(&mut self, block: usize) {
        self.turn += 1;
        self.blocks[block] = Block {
            turn: self.turn,
            end: HEAD as u32,
            changed: true,
            ..Block::default()
        };
        self.open = block;
    }

    pub fn find(&self, id: Id) -> Option<(u64, u32)> {
        let &(block, i) = self.places.get(&id)?;
        let e = self.blocks[block as usize].entries[i as usize];
        Some((self.start(block as usize) + e.at as u64, e.len))
    }

    /// Everything that is there, with its place in the file.
    pub fn all(&self) -> impl Iterator<Item = (Id, u64)> + '_ {
        self.places
            .keys()
            .filter_map(|&id| Some((id, self.find(id)?.0)))
    }

    /// Bytes of a list, with room for one more piece of a zone that isn't in the block yet.
    fn list_size(&self, b: &Block) -> usize {
        (b.entries.len() + 1) * ENTRY + (b.zones.len() + 1) * NAME
    }

    /// The place for a new piece, in the whole file. None: no block is free.
    pub fn put(&mut self, id: Id, len: u32) -> Option<u64> {
        let b = &self.blocks[self.open];
        let need = b.end as usize + len as usize + self.list_size(b);
        if need > self.block as usize {
            let free = self.blocks.iter().position(|b| b.turn == 0 && !b.resting)?;
            if HEAD + len as usize + ENTRY + NAME > self.block as usize {
                return None;
            }
            self.begin(free);
        }
        let open = self.open;
        let b = &mut self.blocks[open];
        let at = b.end;
        self.places
            .insert(id, (open as u32, b.entries.len() as u32));
        b.entries.push(Entry { id, at, len });
        if !b.zones.contains(&id.0) {
            b.zones.push(id.0);
        }
        b.end += len;
        b.changed = true;
        Some(self.start(open) + at as u64)
    }

    /// Whether a piece at this place is the first of its block. Before it is written the block's head has to be zeros: what
    /// the disk still says of the block was true of what lay there before.
    pub fn begins(&self, at: u64) -> bool {
        at % self.block as u64 == HEAD as u64
    }

    /// A piece isn't right on disk, or nobody can need it.
    pub fn forget(&mut self, id: Id) {
        self.places.remove(&id);
    }

    /// Whether a block should be emptied now, so that one is always free: also while what stays
    /// moves on, and while the emptied one still rests.
    pub fn is_short(&self) -> bool {
        self.blocks.iter().filter(|b| b.turn == 0).count() < 2
    }

    /// The same before anybody can say what a piece is worth: empties the block with the most in it that no zone of this
    /// world has, and all else moves on. None if a block has at most a quarter of that.
    ///
    /// Until release 50 nothing was emptied before all zones round the player were open. The store of somebody who comes
    /// back is full, so after a release only two blocks took what came until then, and at a reload the rest came again:
    /// 20.9 MB on an iPhone.
    pub fn leave_old(&mut self) -> Option<Leaving> {
        let full = (0..self.blocks.len()).filter(|&b| b != self.open && self.blocks[b].turn > 0);
        let least = full.map(|b| self.held(b)).min()?;
        (least <= self.block / 4 * 3).then(|| self.leave(|_| 1.0))?
    }

    /// Bytes of the pieces that are read here and nowhere else.
    fn held(&self, block: usize) -> u32 {
        let list = (0..).zip(&self.blocks[block].entries);
        let held = list.filter(|(i, e)| self.places.get(&e.id) == Some(&(block as u32, *i)));
        held.map(|(_, e)| e.len).sum()
    }

    /// Empties the block where that costs the least, by what `worth` says of a piece: 0 for one
    /// that may go, 1 for one that has to stay. What stays is copied to the open block, so the
    /// moves have to be made before anybody writes to this one: call `rested` then.
    pub fn leave(&mut self, worth: impl Fn(Id) -> f32) -> Option<Leaving> {
        let here =
            |b: usize, i: usize, e: &Entry| self.places.get(&e.id) == Some(&(b as u32, i as u32));
        let stays = |b: usize| {
            let list = self.blocks[b].entries.iter().enumerate();
            let held = list.filter(|(i, e)| here(b, *i, e));
            held.map(|(_, e)| worth(e.id) as f64 * e.len as f64)
                .sum::<f64>()
        };
        let full = (0..self.blocks.len()).filter(|&b| b != self.open && self.blocks[b].turn > 0);
        let least = full.map(|b| (stays(b), self.blocks[b].turn, b));
        let (_, _, block) = least.min_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)))?;
        let old = std::mem::take(&mut self.blocks[block]);
        self.blocks[block].resting = true;
        let mut out = Leaving {
            block,
            ..Leaving::default()
        };
        // The worthiest first, as long as there is room for them in the open block.
        let mut held: Vec<(f32, Entry)> = Vec::new();
        for (i, e) in old.entries.iter().enumerate() {
            if self.places.get(&e.id) == Some(&(block as u32, i as u32)) {
                held.push((worth(e.id), *e));
            }
        }
        held.sort_by(|a, b| b.0.total_cmp(&a.0));
        let mut moved = 0;
        for (worth, e) in held {
            self.places.remove(&e.id);
            // At least a quarter of the block must come free, or this would go round in circles.
            moved += e.len;
            let few = moved <= self.block / 4 * 3;
            let to = if worth > 0.0 && few {
                self.put(e.id, e.len)
            } else {
                None
            };
            match to {
                Some(to) => out.moves.push(Move {
                    id: e.id,
                    from: self.start(block) + e.at as u64,
                    to,
                    len: e.len,
                }),
                None => out.gone.push(e.id),
            }
        }
        Some(out)
    }

    /// Nobody reads in an emptied block any more. Its list is wiped with the next `unsaved`.
    pub fn rested(&mut self, block: usize) {
        let b = &mut self.blocks[block];
        b.resting = false;
        b.changed = true;
    }

    /// Blocks whose list has to be written: the head, for the block's start, and the list, for its
    /// end. An emptied one gets a head of zeros, or the next visit would find a full disk.
    pub fn unsaved(&mut self) -> Vec<(u64, Vec<u8>, u64, Vec<u8>)> {
        let mut out = Vec::new();
        for i in 0..self.blocks.len() {
            if !std::mem::take(&mut self.blocks[i].changed) {
                continue;
            }
            let b = &self.blocks[i];
            if b.turn == 0 {
                out.push((
                    self.start(i),
                    vec![0; HEAD],
                    self.start(i) + HEAD as u64,
                    Vec::new(),
                ));
                continue;
            }
            let mut list = Vec::with_capacity(self.list_size(b));
            for e in b.entries.iter().rev() {
                let zone = b.zones.iter().position(|&z| z == e.id.0).unwrap_or(0);
                list.extend(
                    [zone as u32, e.id.1, e.len]
                        .iter()
                        .flat_map(|n| n.to_le_bytes()),
                );
            }
            b.zones
                .iter()
                .for_each(|&z| list.extend(self.names[z as usize]));
            let mut head = MAGIC.to_vec();
            head.extend(b.turn.to_le_bytes());
            head.extend((b.entries.len() as u32).to_le_bytes());
            head.extend((b.zones.len() as u32).to_le_bytes());
            head.extend(format::hash16(&list));
            head.resize(HEAD, 0);
            let start = self.start(i);
            let end = start + self.block as u64 - list.len() as u64;
            out.push((start, head, end, list));
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const BLOCK: u32 = 10_000;

    /// A disk in memory, and what should be on it.
    struct Test {
        shelf: Shelf,
        disk: Vec<u8>,
        zones: Vec<[u8; 32]>,
    }

    fn content(id: Id, len: u32) -> Vec<u8> {
        (0..len).map(|i| (id.0 * 31 + id.1 * 7 + i) as u8).collect()
    }

    impl Test {
        fn new(blocks: usize) -> Test {
            let zones = vec![[1; 32], [2; 32]];
            let shelf = Shelf::new(blocks as u64 * BLOCK as u64, BLOCK, &zones);
            let disk = vec![0; shelf.size() as usize];
            let mut t = Test { shelf, disk, zones };
            t.shelf.go_on();
            t
        }
        fn write(&mut self, at: u64, bytes: &[u8]) {
            self.disk[at as usize..at as usize + bytes.len()].copy_from_slice(bytes);
        }
        fn put(&mut self, id: Id, len: u32) -> bool {
            let place = self.shelf.put(id, len);
            if let Some(at) = place {
                if self.shelf.begins(at) {
                    self.write(at - HEAD as u64, &[0; HEAD]);
                }
                self.write(at, &content(id, len));
            }
            place.is_some()
        }
        fn leave(&mut self, worth: impl Fn(Id) -> f32) -> Leaving {
            let l = self.shelf.leave(worth).unwrap();
            for m in &l.moves {
                let part = self.disk[m.from as usize..][..m.len as usize].to_vec();
                self.write(m.to, &part);
            }
            self.shelf.rested(l.block);
            l
        }
        fn save(&mut self) {
            for (start, head, end, list) in self.shelf.unsaved() {
                self.write(start, &head);
                self.write(end, &list);
            }
        }
        /// Every piece that the shelf knows is really there.
        fn check(&self) -> usize {
            let all: Vec<_> = self.shelf.all().collect();
            for &(id, at) in &all {
                let (same, len) = self.shelf.find(id).unwrap();
                assert_eq!(same, at);
                assert!(
                    self.disk[at as usize..][..len as usize] == content(id, len),
                    "{id:?}"
                );
            }
            all.len()
        }
        fn open_again(&mut self) {
            let mut shelf = Shelf::new(self.shelf.size(), BLOCK, &self.zones);
            for b in 0..shelf.blocks() {
                let start = shelf.start(b) as usize;
                let block = &self.disk[start..start + BLOCK as usize];
                shelf.take(b, &block[..HEAD], |n| {
                    Some(block[BLOCK as usize - n..].to_vec())
                });
            }
            shelf.go_on();
            self.shelf = shelf;
        }
    }

    #[test]
    fn pieces_of_another_size_are_not_taken_for_these() {
        let mut t = Test::new(4);
        t.zones = names(&t.zones, 64 << 10);
        assert_eq!(t.zones, [[1; 32], [2; 32]], "as release 37 wrote them");
        assert!(t.put((0, 0), 700) && t.put((1, 3), 900));
        t.save();
        t.open_again();
        assert_eq!(t.check(), 2);
        t.zones = names(&t.zones, 16 << 10);
        t.open_again();
        assert_eq!(t.check(), 0);
    }

    #[test]
    fn a_new_one_fills_from_its_start() {
        let mut t = Test::new(5);
        let at: Vec<u64> = (0..4).filter_map(|i| t.shelf.put((0, i), 6_000)).collect();
        let head = HEAD as u64;
        assert_eq!(at, [head, 10_000 + head, 20_000 + head, 30_000 + head]);
    }

    #[test]
    fn what_is_put_is_found_also_by_the_next_visit() {
        let mut t = Test::new(5);
        for i in 0..60 {
            assert!(t.put((i % 2, i), 300 + i * 7));
        }
        assert_eq!(t.check(), 60);
        t.save();
        // Not written down yet: the next visit doesn't know it.
        assert!(t.put((0, 1000), 50));
        t.open_again();
        assert_eq!(t.check(), 60);
        assert!(t.put((1, 1001), 50));
        assert_eq!(t.check(), 61);
        // A damaged list costs its block, and nothing else.
        t.save();
        t.disk[BLOCK as usize - 1] ^= 1;
        t.open_again();
        let left = t.check();
        assert!(left < 61 && left > 30, "{left}");
        // Another world doesn't take what isn't its own.
        t.zones[1] = [3; 32];
        t.open_again();
        assert!(t.shelf.all().all(|(id, _)| id.0 == 0));
        assert!(t.check() > 0);
    }

    #[test]
    fn it_never_grows_and_what_has_to_stay_stays() {
        let mut t = Test::new(10);
        // Every hundredth piece has to stay, the others only as long as they are new.
        let mut stay = Vec::new();
        for i in 0..5_000u32 {
            while t.shelf.is_short() {
                let worth = |id: Id| {
                    if id.1.is_multiple_of(100) {
                        1.0
                    } else {
                        5.0 / (10 + i - id.1) as f32
                    }
                };
                let l = t.leave(worth);
                assert!(l.gone.iter().all(|id| id.1 % 100 != 0), "{l:?}");
            }
            let id = (i % 2, i);
            assert!(t.put(id, 100 + i % 700), "one block is always free");
            if i % 100 == 0 {
                stay.push(id);
            }
            // The last few are there whatever happens.
            for k in i.saturating_sub(20)..=i {
                assert!(t.shelf.find((k % 2, k)).is_some(), "{k} after {i}");
            }
            if i % 500 == 0 {
                let held = t.check();
                let short = t.shelf.is_short();
                t.save();
                t.open_again();
                assert_eq!(
                    (t.check(), t.shelf.is_short()),
                    (held, short),
                    "nothing comes back"
                );
            }
        }
        assert!(stay.iter().all(|&id| t.shelf.find(id).is_some()));
        assert!(t.disk.len() as u64 == t.shelf.size());
    }

    #[test]
    fn a_full_store_takes_the_next_releases_zone_before_anybody_knows_what_is_worth_keeping() {
        // Two zones of 40 pieces each, in as many blocks as the page takes for them.
        let mut t = Test::new(12);
        let all = |zone: u32| (0..40).map(move |i| (zone, i));
        assert!(all(0).chain(all(1)).all(|id| t.put(id, 900)));
        t.save();
        for release in 3..9u8 {
            t.zones[1] = [release; 32];
            t.open_again();
            assert_eq!(t.check(), 40, "the other zone stays in release {release}");
            for (n, id) in all(1).enumerate() {
                while t.shelf.is_short() {
                    let Some(l) = t.shelf.leave_old() else { break };
                    assert!(l.gone.is_empty());
                    for m in &l.moves {
                        let part = t.disk[m.from as usize..][..m.len as usize].to_vec();
                        t.write(m.to, &part);
                    }
                    t.shelf.rested(l.block);
                }
                assert!(t.put(id, 900), "piece {n} of release {release} has a place");
            }
            t.save();
            t.open_again();
            assert_eq!(t.check(), 80, "and nothing comes again in release {release}");
        }
        // Where all is of use, nothing goes.
        let mut t = Test::new(12);
        assert!(all(0).chain(all(1)).all(|id| t.put(id, 900)));
        assert_eq!(t.shelf.leave_old(), None);
    }

    /// What a release loads: a hundred pieces of one zone, and in the next release of the other, so their bytes differ.
    fn of(release: u8) -> impl Iterator<Item = Id> {
        (0..100).map(move |i| (release as u32 % 2, i))
    }
    /// A store that is full of a release, and the page of the next one opens it. All of its zones are new.
    fn after_a_release_that_changes_all() -> Test {
        let mut t = Test::new(12);
        assert!(
            of(2).all(|id| t.put(id, 900)),
            "ten blocks of ten pieces, and two are empty"
        );
        t.save();
        t.zones = vec![[3; 32], [4; 32]];
        t.open_again();
        assert_eq!(t.check(), 0);
        t
    }

    #[test]
    fn after_a_release_that_changes_all_zones_no_piece_waits_for_a_loader_to_answer() {
        let mut t = after_a_release_that_changes_all();
        // As the fetcher does it, but all loaders are busy opening zones, and none answers: nothing is ever `rested`.
        let mut asked_again = Vec::new();
        for id in of(3) {
            while t.shelf.is_short() {
                let Some(l) = t.shelf.leave_old() else { break };
                assert!(l.moves.is_empty() && l.gone.is_empty());
            }
            if !t.put(id, 900) {
                asked_again.push(id);
            }
        }
        assert!(
            asked_again.is_empty(),
            "{} of 100 pieces have no place",
            asked_again.len()
        );
        t.save();
        t.open_again();
        assert_eq!(t.check(), 100, "and the next visit asks for none of them");
    }

    #[test]
    fn a_page_of_the_release_before_finds_each_piece_whole_or_not_at_all() {
        let mut t = after_a_release_that_changes_all();
        let old = |t: &Test| {
            let mut old = Test {
                shelf: Shelf::new(t.shelf.size(), BLOCK, &[]),
                disk: t.disk.clone(),
                zones: vec![[1; 32], [2; 32]],
            };
            old.open_again();
            old
        };
        // Opening it took nothing from the other page.
        assert_eq!(old(&t).check(), 100);
        let before = old(&t);
        for (n, id) in of(3).enumerate() {
            assert!(t.put(id, 850));
            if n % 7 == 6 {
                t.save();
            }
            // The page may end after each piece. `check` looks at every byte of what the lists say.
            let left = old(&t).check();
            let begun = (n + 1).div_ceil(10) * 10;
            assert!(
                left >= 100 - begun && left < 100,
                "{left} left after {} pieces",
                n + 1
            );
            // A loader of the other page that knows the places from before reads what it did, wherever nothing is new.
            let same = before.shelf.all().filter(|&((zone, piece), at)| {
                t.disk[at as usize..][..900] == content((zone, piece), 900)
            });
            assert!(same.count() >= 100 - begun);
            // And whoever opens this page again never gets a piece that isn't whole.
            let mut again = Test {
                shelf: Shelf::new(t.shelf.size(), BLOCK, &[]),
                disk: t.disk.clone(),
                zones: t.zones.clone(),
            };
            again.open_again();
            assert!(again.check() >= (n + 1) / 7 * 7);
        }
    }

    #[test]
    fn a_block_rests_until_nobody_reads_there() {
        let mut t = Test::new(3);
        while t.put((0, t.shelf.all().count() as u32), 900) {}
        let l = t.shelf.leave(|_| 0.0).unwrap();
        assert!(t.shelf.put((1, 0), 900).is_none());
        t.shelf.rested(l.block);
        assert!(t.put((1, 0), 900));
        t.check();
    }
}
