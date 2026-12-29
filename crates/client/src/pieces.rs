//! The pieces a zone's file comes in.
//!
//! In a shard segments of pages, segments of texture tiles and solid pages come after the front, which
//! holds all its tables. Each of those is a piece: it has its own checksum, so it can come alone
//! and in any order. They are numbered in that order.
//!
//! In a zone file every group, near part, tile and solid page is a pack with a checksum of its own. That
//! would be a hundred thousand pieces for ten zones, so neighbours are one piece together.

use std::ops::Range;

use format::solid::Solid;
use format::zone::Blocks;
use format::zone::today::{Of, Today};
use format::{NONE, PageEntry, Segment, Shard, page_kind, tag};

use crate::front::{COARSE, Start};
use crate::order::Piece;

/// Pages of this step and coarser are a zone's first look: an error of some 4 m and more.
pub const FIRST_LOOK: u8 = 8;
/// Bytes of packs that become one piece. A longer pack is one by itself. With 64 KB, as until release 37, the first
/// view brought 38 MB, and with 16 it's 30. Less gains little more, and each piece costs time in every plan.
pub const PACKS: u32 = 16 << 10;
/// The same where pieces aren't kept on disk. The picture asks for the groups of a large piece at many different
/// times, each only once, and by the next time the piece would be gone from memory: a flight in a private window
/// brought every piece up to 37 times.
pub const PACKS_IN_MEMORY: u32 = 4 << 10;
/// A first look is fetched together with the front, unless it is larger than this.
const WITH_FRONT: u64 = 4 << 20;

/// What the drawing worker wants of a zone.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Ask {
    /// All of a group: `Zone::answer`. Its shapes packed or not: `format::tight`.
    Group(u32, bool),
    /// Near pages of a group, a bit for each: `Zone::near_pages`.
    Near(u32, u32, bool),
    /// So many texture tiles from this one on, in the blocks that the card reads: `Zone::tiles`.
    Tiles(u32, u32, Blocks),
    /// `Zone::solid`.
    Solid(u32),
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Pieces {
    pub list: Vec<Piece>,
    /// How many of them are segments of pages, and of pages or tiles.
    pages: usize,
    segments: usize,
}

/// A ball round two balls.
pub(crate) fn around(a: [f32; 4], b: [f32; 4]) -> [f32; 4] {
    let d = [0, 1, 2].map(|k| b[k] - a[k]);
    let far = d.iter().map(|v| v * v).sum::<f32>().sqrt();
    if far + b[3] <= a[3] {
        return a;
    }
    if far + a[3] <= b[3] {
        return b;
    }
    let r = (far + a[3] + b[3]) / 2.0;
    let t = (r - a[3]) / far;
    [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t, r]
}

/// A ball round the whole zone.
fn round_all(shard: &Shard) -> [f32; 4] {
    let head = &shard.root.header;
    let (low, high) = (head.bounds_min, head.bounds_max);
    let half = [0, 1, 2].map(|k| (high[k] - low[k]) / 2.0);
    [
        low[0] + half[0],
        low[1] + half[1],
        low[2] + half[2],
        half.iter().map(|v| v * v).sum::<f32>().sqrt(),
    ]
}

/// The pieces of a zone file. What is in one piece is of one step and one sort, and lies close together
/// as far as the file has it so.
fn packs(shard: &Shard, today: &Today, most: u32) -> Vec<Piece> {
    let whole = round_all(shard);
    let mut list: Vec<Piece> = Vec::new();
    let mut last = None;
    for p in today.pieces() {
        let e = &p.entry;
        let group = match p.of {
            Of::Group(g) | Of::Near(g) => shard.tables.groups.get(g),
            _ => None,
        };
        // A model's own shape can stand anywhere in the zone.
        let ball = group.filter(|g| g.model == 0).map_or(whole, |g| g.sphere);
        let one = Piece {
            at: e.offset,
            len: e.len,
            ball,
            error: group.map_or(0.0, |g| g.error),
            first: group.is_some_and(|g| g.tier >= COARSE),
        };
        let sort = (
            std::mem::discriminant(&p.of),
            group.map(|g| (g.tier, g.model == 0)),
        );
        match list.last_mut() {
            Some(l)
                if last == Some(sort)
                    && l.at + l.len as u64 == one.at
                    && l.len + one.len <= most =>
            {
                l.len += one.len;
                l.ball = around(l.ball, one.ball);
                l.error = l.error.max(one.error);
            }
            _ => list.push(one),
        }
        last = Some(sort);
    }
    list
}

impl Pieces {
    pub fn of(start: &Start) -> Result<Pieces, String> {
        Pieces::cut(start, PACKS)
    }

    /// With so many bytes of packs in one piece at most. Everybody on a visit has to take the same.
    pub fn cut(start: &Start, most: u32) -> Result<Pieces, String> {
        let shard = &start.shard()?;
        if let Some(today) = &start.today {
            let list = packs(shard, today, most);
            return Pieces {
                list,
                pages: 0,
                segments: 0,
            }
            .in_order();
        }
        let t = &shard.tables;
        let whole = round_all(shard);
        // Whether a page's metres are the zone's. A model's own shape can stand anywhere in it.
        let placed = |p: &PageEntry| {
            let owner = match p.kind {
                page_kind::NEAR => t.pages.get(p.first_group),
                _ => Some(p),
            };
            let group = owner.and_then(|p| t.groups.get(p.first_group));
            group.is_some_and(|g| g.model == 0)
        };
        let segment = |s: &Segment| Piece {
            at: s.offset.get(),
            len: s.stored,
            ball: whole,
            error: 0.0,
            first: false,
        };
        let mut list = Vec::new();
        for s in t.segments.iter() {
            let pages = s.first_page..s.first_page + s.page_count as u32;
            let mut piece = segment(s);
            let mut ball = None;
            for p in pages.filter_map(|p| t.pages.get(p)) {
                let one = if placed(p) { p.sphere } else { whole };
                ball = Some(ball.map_or(one, |b| around(b, one)));
                piece.error = piece.error.max(p.error);
            }
            piece.ball = ball.unwrap_or(whole);
            piece.first = s.tier >= FIRST_LOOK;
            list.push(piece);
        }
        let pages = list.len();
        list.extend(shard.tile_segments.iter().map(segment));
        let segments = list.len();
        if let Some(c) = shard.root.find(tag::SOLD, 0) {
            let solid = Solid::trusted(shard.solid).map_err(|e| e.to_string())?;
            for p in solid.pages {
                list.push(Piece {
                    at: c.offset.get() + p.offset as u64,
                    len: p.stored,
                    ball: whole,
                    error: 0.0,
                    first: false,
                });
            }
        }
        Pieces {
            list,
            pages,
            segments,
        }
        .in_order()
    }

    fn in_order(self) -> Result<Pieces, String> {
        let end = |p: &Piece| p.at + p.len as u64;
        match self.list.is_sorted_by(|a, b| end(a) <= b.at) {
            true => Ok(self),
            false => Err("the parts of the file aren't in order".into()),
        }
    }

    /// Each piece that has something of a model in it, and the model's number, in the order of the pieces. Of a zone file only: a
    /// shard's pieces are too large to stand anywhere in particular.
    pub fn models(&self, start: &Start) -> Result<Vec<[u32; 2]>, String> {
        let shard = &start.shard()?;
        let mut out = Vec::new();
        for p in start.today.iter().flat_map(|t| t.pieces()) {
            let (Of::Group(g) | Of::Near(g)) = p.of else {
                continue;
            };
            let model = shard.tables.groups.get(g).map_or(0, |g| g.model);
            let piece = self.at(p.entry.offset, p.entry.len as usize);
            if let Some((piece, _)) = piece.filter(|_| model != 0) {
                out.push([piece as u32, model.into()]);
            }
        }
        out.sort_unstable();
        out.dedup();
        Ok(out)
    }

    /// How many of the first ones are segments of pages.
    pub fn of_pages(&self) -> usize {
        self.pages
    }

    /// Up to here the file is worth fetching in one go before anything else.
    pub fn first_end(&self, front: u64) -> u64 {
        let first = self.list.iter().take_while(|p| p.first).last();
        let end = first.map_or(front, |p| p.at + p.len as u64).max(front);
        if end - front > WITH_FRONT { front } else { end }
    }

    /// The piece that holds these bytes of the file, and how far into it they begin.
    pub fn at(&self, at: u64, len: usize) -> Option<(usize, u64)> {
        let i = self.list.partition_point(|p| p.at <= at).checked_sub(1)?;
        let (p, inside) = (&self.list[i], at - self.list[i].at);
        (inside + len as u64 <= p.len as u64).then_some((i, inside))
    }

    /// The pieces that must be there before a question can be answered.
    pub fn needs(&self, rows: Rows, ask: &Ask) -> Result<Vec<usize>, String> {
        let shard = match rows {
            Rows::Shard(shard) => shard,
            Rows::Zone(today) => return self.needs_packs(today, ask),
        };
        let t = &shard.tables;
        let mut out: Vec<usize> = Vec::new();
        let mut add = |piece: usize| {
            if !out.contains(&piece) {
                out.push(piece);
            }
        };
        match *ask {
            Ask::Group(group, _) => {
                let g = t.groups.get(group).ok_or("no such group")?;
                for i in 0..g.page_count as u32 {
                    let page = t.pages.get(g.first_page + i).ok_or("no such page")?;
                    add(page.segment as usize);
                }
            }
            Ask::Near(group, which, _) => {
                let g = t.groups.get(group).ok_or("no such group")?;
                for i in (0..32).filter(|i| which >> i & 1 == 1) {
                    let owner = (i < g.page_count as u32).then(|| t.pages.get(g.first_page + i));
                    let near = owner.flatten().ok_or("no such page")?.near_page;
                    let near = (near != NONE).then(|| t.pages.get(near)).flatten();
                    add(near.ok_or("no such near page")?.segment as usize);
                }
            }
            Ask::Tiles(first, count, _) => {
                for tile in first..first.saturating_add(count) {
                    let i = shard
                        .tile_segments
                        .partition_point(|s| s.first_page <= tile);
                    let i = i.checked_sub(1).ok_or("no such texture tile")?;
                    add(self.pages + i);
                }
            }
            // The tables of what is solid lie in the front.
            Ask::Solid(0) => {}
            Ask::Solid(page) => add(self.segments + page as usize - 1),
        }
        match out.iter().all(|&p| p < self.list.len()) {
            true => Ok(out),
            false => Err("no such part of the file".into()),
        }
    }
}

pub(crate) const ZSTD: [u8; 4] = [0x28, 0xb5, 0x2f, 0xfd];

/// More than this no packed file may say it holds: a damaged one could ask for any amount.
const MOST_UNPACKED: u64 = 1 << 28;

/// `unpacked` for a file of `size` bytes in whole words. What comes out starts on a word too. A packed
/// file has to say how long it gets, as `zstd` writes it for a file.
pub fn unpacked_words(words: Vec<u32>, size: usize) -> Result<(Vec<u32>, usize), String> {
    use std::io::Read;
    let bytes = &bytemuck::cast_slice::<u32, u8>(&words)[..size];
    if !bytes.starts_with(&ZSTD) {
        return Ok((words, size));
    }
    let bad = |e: &dyn std::fmt::Display| format!("packed badly: {e}");
    let mut from = ruzstd::decoding::StreamingDecoder::new(bytes).map_err(|e| bad(&e))?;
    let size = from.decoder.content_size();
    if !(1..=MOST_UNPACKED).contains(&size) {
        return Err(bad(&format!("it says that it holds {size} bytes")));
    }
    let size = size as usize;
    let mut out = vec![0u32; size.div_ceil(4)];
    let to = &mut bytemuck::cast_slice_mut(&mut out)[..size];
    from.read_exact(to).map_err(|e| bad(&e))?;
    match from.read(&mut [0]) {
        Ok(0) => Ok((out, size)),
        Ok(_) => Err(bad(&"it is longer than it says")),
        Err(e) => Err(bad(&e)),
    }
}

impl Pieces {
    /// `needs` for a zone file.
    fn needs_packs(&self, today: &Today, ask: &Ask) -> Result<Vec<usize>, String> {
        let bad = |e: format::Error| e.to_string();
        let mut packs: Vec<u32> = Vec::new();
        for page in pages_of(Rows::Zone(today), ask)? {
            today.needs(page, &mut packs).map_err(bad)?;
        }
        match *ask {
            Ask::Tiles(first, count, _) => {
                let tiles = first..first.saturating_add(count);
                let tiles = tiles.map(|t| today.tile_piece(t).ok_or("no such texture tile"));
                packs = tiles.collect::<Result<_, _>>()?;
            }
            Ask::Solid(page) if page > 0 => {
                packs.push(today.solid_piece(page - 1).ok_or("no such solid page")?);
            }
            _ => {}
        }
        let mut out: Vec<usize> = Vec::with_capacity(packs.len());
        for p in packs {
            let e = today.piece(p).ok_or("no such pack")?.entry;
            let (piece, _) = self
                .at(e.offset, e.len as usize)
                .ok_or("no such part of the file")?;
            if !out.contains(&piece) {
                out.push(piece);
            }
        }
        Ok(out)
    }
}

/// Who knows the pages of an open zone.
#[derive(Clone, Copy)]
pub enum Rows<'a> {
    /// A shard's own tables.
    Shard(&'a Shard<'a>),
    /// What finds the packs of a zone file. The tables that were made up for that one may be gone.
    Zone(&'a Today),
}

impl Rows<'_> {
    /// The pages of a group, but for the near ones.
    fn of_group(self, group: u32) -> Option<Range<u32>> {
        match self {
            Rows::Shard(shard) => {
                let g = shard.tables.groups.get(group)?;
                Some(g.first_page..g.first_page + g.page_count as u32)
            }
            Rows::Zone(today) => today.pages_of(group),
        }
    }

    /// What the page table says of a page. For a zone file that may lack its ball, its error and its segment.
    pub fn page(self, number: u32) -> Option<PageEntry> {
        match self {
            Rows::Shard(shard) => shard.tables.pages.get(number).copied(),
            Rows::Zone(today) => today.entry(number),
        }
    }
}

/// The numbers of the pages that answer a question.
pub fn pages_of(rows: Rows, ask: &Ask) -> Result<Vec<u32>, String> {
    let (group, which) = match *ask {
        Ask::Group(group, _) => (group, None),
        Ask::Near(group, which, _) => (group, Some(which)),
        _ => return Ok(Vec::new()),
    };
    let own = rows.of_group(group).ok_or("no such group")?;
    let Some(which) = which else {
        return Ok(own.collect());
    };
    let near = |i: u32| {
        let owner = own.clone().nth(i as usize).and_then(|p| rows.page(p));
        let near = owner.ok_or("no such page")?.near_page;
        match near {
            NONE => Err("no such near page".to_string()),
            near => Ok(near),
        }
    };
    (0..32).filter(|i| which >> i & 1 == 1).map(near).collect()
}

/// Small files may come packed with zstd. Those that aren't stay as they are.
pub fn unpacked(bytes: Vec<u8>) -> Result<Vec<u8>, String> {
    if !bytes.starts_with(&ZSTD) {
        return Ok(bytes);
    }
    let bad = |e: &dyn std::fmt::Display| format!("packed badly: {e}");
    let mut from = ruzstd::decoding::StreamingDecoder::new(&bytes[..]).map_err(|e| bad(&e))?;
    let mut out = Vec::new();
    std::io::Read::read_to_end(&mut from, &mut out).map_err(|e| bad(&e))?;
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::front::front_len;

    #[test]
    fn a_ball_holds_both_balls() {
        let (a, b) = ([0.0, 0.0, 0.0, 1.0], [10.0, 0.0, 0.0, 2.0]);
        assert_eq!(around(a, b), [5.5, 0.0, 0.0, 6.5]);
        assert_eq!(around(b, a), [5.5, 0.0, 0.0, 6.5]);
        let small = [0.5, 0.0, 0.0, 0.1];
        assert_eq!(around(a, small), a);
        assert_eq!(around(small, a), a);
        assert_eq!(around(a, a), a);
    }

    #[test]
    fn a_packed_file_fills_whole_words() {
        // One block of five plain bytes, after the size of the whole.
        let file = |size: u8| {
            let head = [0x28, 0xb5, 0x2f, 0xfd, 0x20, size, 5 << 3 | 1, 0, 0];
            let bytes = [&head[..], &[1, 2, 3, 4, 5]].concat();
            let mut words = vec![0u32; bytes.len().div_ceil(4)];
            bytemuck::cast_slice_mut(&mut words)[..bytes.len()].copy_from_slice(&bytes);
            unpacked_words(words, bytes.len())
        };
        assert_eq!(file(5), Ok((vec![0x0403_0201, 5], 5)));
        assert!([0, 4, 6].iter().all(|&n| file(n).is_err()));
        assert_eq!(unpacked_words(vec![7, 8], 6), Ok((vec![7, 8], 6)));
    }

    /// With a real file: `PACKED="a.zst a" cargo test -p client pieces`.
    #[test]
    fn a_packed_file_reads_like_the_plain_one() {
        assert_eq!(unpacked(vec![1, 2, 3]), Ok(vec![1, 2, 3]));
        assert!(unpacked(vec![0x28, 0xb5, 0x2f, 0xfd, 9]).is_err());
        let Ok(files) = std::env::var("PACKED") else {
            return;
        };
        let (packed, plain) = files.split_once(' ').unwrap();
        let began = std::time::Instant::now();
        let out = unpacked(std::fs::read(packed).unwrap()).unwrap();
        println!("{} bytes in {:?}", out.len(), began.elapsed());
        assert!(out == std::fs::read(plain).unwrap());
    }

    /// With real files of either form: `SHARDS="a.wshard b.wshard" cargo test -p client pieces -- --nocapture`.
    #[test]
    fn real_files_are_all_pieces() {
        let Ok(files) = std::env::var("SHARDS") else {
            return;
        };
        for name in files.split_whitespace() {
            let file = std::fs::read(name).unwrap();
            let front = front_len(&file).unwrap().unwrap() as u64;
            let start = Start::read(&file).unwrap();
            let (shard, today) = (start.shard().unwrap(), start.today.as_deref());
            let rows = today.map_or(Rows::Shard(&shard), Rows::Zone);
            let all = Pieces::of(&start).unwrap();
            let end = |p: &Piece| p.at + p.len as u64;
            let sum: u64 = all.list.iter().map(|p| p.len as u64).sum();
            let first = all.list.iter().filter(|p| p.first);
            let first: u64 = first.map(|p| p.len as u64).sum();
            println!(
                "{name}: {}, front {front}, {} pieces of {sum} bytes, file {}, first look {first}, \
                 with the front {}, {} without error",
                if today.is_some() {
                    "zone file"
                } else {
                    "shard"
                },
                all.list.len(),
                file.len(),
                all.first_end(front),
                all.list.iter().filter(|p| p.error == 0.0).count(),
            );
            assert!(end(all.list.last().unwrap()) <= file.len() as u64);
            // A zone file has its first look in its front, and some packs that are a little finer.
            let apart = |p: &Piece| p.at >= front || today.is_some() && end(p) <= front;
            assert!(all.list.iter().all(apart));
            let begins = |p: &Piece| !p.first || end(p) <= front;
            assert!(today.is_none() || all.list.iter().all(begins));
            for (i, p) in all.list.iter().enumerate() {
                assert_eq!(all.at(p.at, p.len as usize), Some((i, 0)));
                assert_eq!(all.at(p.at + 1, p.len as usize), None);
                assert!(
                    p.ball.iter().chain([&p.error]).all(|v| v.is_finite()),
                    "{p:?}"
                );
            }
            // Every question the streamer and the feet can ask names pieces, and together they name them all.
            let mut asked = vec![false; all.list.len()];
            let mut ask = |a: Ask| {
                let needs = all.needs(rows, &a);
                let needs = needs.unwrap_or_else(|e| panic!("{a:?}: {e}"));
                assert!(!needs.is_empty(), "{a:?}");
                needs.iter().for_each(|&i| asked[i] = true);
                needs.len()
            };
            let t = &shard.tables;
            for g in 0..t.groups.len() as u32 {
                ask(Ask::Group(g, false));
                let group = t.groups.get(g).unwrap();
                let near = |p: &u32| t.pages.get(group.first_page + p).unwrap().near_page != NONE;
                let which = (0..group.page_count as u32).filter(near);
                match which.fold(0, |w, p| w | 1 << p) {
                    0 => {}
                    which => {
                        ask(Ask::Near(g, which, false));
                    }
                }
            }
            let tiles = shard.root.header.tile_count;
            if tiles > 0 {
                let pieces = ask(Ask::Tiles(0, tiles, Blocks::Astc));
                assert!(today.is_some() || pieces == all.segments - all.pages);
            }
            if !shard.solid.is_empty() {
                let solid = Solid::trusted(shard.solid).unwrap();
                (1..=solid.pages.len() as u32).for_each(|page| {
                    ask(Ask::Solid(page));
                });
            }
            let left = asked.iter().position(|a| !a);
            assert!(
                left.is_none(),
                "nobody asks for {:?}",
                left.map(|i| &all.list[i])
            );
        }
    }
}
