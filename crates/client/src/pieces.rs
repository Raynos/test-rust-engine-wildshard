//! The pieces a zone's file comes in.
//!
//! After the file's front, which holds all its tables, come segments of pages, segments of texture
//! tiles and solid pages. Each of those is a piece: it has its own checksum, so it can come alone
//! and in any order. They are numbered in that order.

use format::solid::Solid;
use format::{NONE, PageEntry, Segment, Shard, page_kind, tag};

use crate::order::Piece;

/// Pages of this step and coarser are a zone's first look: an error of some 4 m and more.
pub const FIRST_LOOK: u8 = 8;
/// A first look is fetched together with the front, unless it is larger than this.
const WITH_FRONT: u64 = 4 << 20;

/// What the drawing worker wants of a zone.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Ask {
    /// All of a group: `Zone::answer`.
    Group(u32),
    /// Near pages of a group, a bit for each: `Zone::near_pages`.
    Near(u32, u32),
    /// So many texture tiles from this one on: `Zone::tiles`.
    Tiles(u32, u32),
    /// `Zone::solid`.
    Solid(u32),
}

pub struct Pieces {
    pub list: Vec<Piece>,
    /// How many of them are segments of pages, and of pages or tiles.
    pages: usize,
    segments: usize,
}

/// A ball round two balls.
fn around(a: [f32; 4], b: [f32; 4]) -> [f32; 4] {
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

impl Pieces {
    pub fn of(shard: &Shard) -> Result<Pieces, String> {
        let t = &shard.tables;
        let head = &shard.root.header;
        let (low, high) = (head.bounds_min, head.bounds_max);
        let half = [0, 1, 2].map(|k| (high[k] - low[k]) / 2.0);
        let whole = [
            low[0] + half[0],
            low[1] + half[1],
            low[2] + half[2],
            half.iter().map(|v| v * v).sum::<f32>().sqrt(),
        ];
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
        if !list.is_sorted_by(|a, b| a.at + a.len as u64 <= b.at) {
            return Err("the parts of the file aren't in order".into());
        }
        Ok(Pieces {
            list,
            pages,
            segments,
        })
    }

    /// How many of the first ones are segments of pages.
    pub fn of_pages(&self) -> usize {
        self.pages
    }

    /// Up to here the file is worth fetching in one go before anything else.
    pub fn first_end(&self, front: u64) -> u64 {
        let first = self.list.iter().take_while(|p| p.first).last();
        let end = first.map_or(front, |p| p.at + p.len as u64);
        if end - front > WITH_FRONT { front } else { end }
    }

    /// The piece that begins at this byte of the file.
    pub fn at(&self, at: u64) -> Option<usize> {
        self.list.binary_search_by_key(&at, |p| p.at).ok()
    }

    /// The pieces that must be there before a question can be answered.
    pub fn needs(&self, shard: &Shard, ask: &Ask) -> Result<Vec<usize>, String> {
        let t = &shard.tables;
        let mut out: Vec<usize> = Vec::new();
        let mut add = |piece: usize| {
            if !out.contains(&piece) {
                out.push(piece);
            }
        };
        match *ask {
            Ask::Group(group) => {
                let g = t.groups.get(group).ok_or("no such group")?;
                for i in 0..g.page_count as u32 {
                    let page = t.pages.get(g.first_page + i).ok_or("no such page")?;
                    add(page.segment as usize);
                }
            }
            Ask::Near(group, which) => {
                let g = t.groups.get(group).ok_or("no such group")?;
                for i in (0..32).filter(|i| which >> i & 1 == 1) {
                    let owner = (i < g.page_count as u32).then(|| t.pages.get(g.first_page + i));
                    let near = owner.flatten().ok_or("no such page")?.near_page;
                    let near = (near != NONE).then(|| t.pages.get(near)).flatten();
                    add(near.ok_or("no such near page")?.segment as usize);
                }
            }
            Ask::Tiles(first, count) => {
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

const ZSTD: [u8; 4] = [0x28, 0xb5, 0x2f, 0xfd];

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

    /// With real files: `SHARDS="a.wshard b.wshard" cargo test -p client pieces -- --nocapture`.
    #[test]
    fn real_files_are_all_pieces() {
        let Ok(files) = std::env::var("SHARDS") else {
            return;
        };
        for name in files.split_whitespace() {
            let file = std::fs::read(name).unwrap();
            let mut words = vec![0u32; file.len().div_ceil(4)];
            bytemuck::cast_slice_mut::<u32, u8>(&mut words)[..file.len()].copy_from_slice(&file);
            let bytes = &bytemuck::cast_slice::<u32, u8>(&words)[..file.len()];
            let front = format::Root::parse(bytes).unwrap().front_len();
            let shard = Shard::parse_front(&bytes[..front as usize]).unwrap();
            let all = Pieces::of(&shard).unwrap();
            let end = |p: &Piece| p.at + p.len as u64;
            let sum: u64 = all.list.iter().map(|p| p.len as u64).sum();
            let first = all.list.iter().filter(|p| p.first);
            let first: u64 = first.map(|p| p.len as u64).sum();
            println!(
                "{name}: front {front}, {} pieces, {} between them, first look {first}, with the \
                 front {}, {} without error",
                all.list.len(),
                file.len() as u64 - front - sum,
                all.first_end(front),
                all.list.iter().filter(|p| p.error == 0.0).count(),
            );
            assert!(all.list[0].at >= front && end(all.list.last().unwrap()) <= file.len() as u64);
            for (i, p) in all.list.iter().enumerate() {
                assert_eq!(all.at(p.at), Some(i));
                assert_eq!(all.at(p.at + 1), None);
                assert!(
                    p.ball.iter().chain([&p.error]).all(|v| v.is_finite()),
                    "{p:?}"
                );
            }
            // Every question the streamer can ask names pieces.
            for g in 0..shard.tables.groups.len() as u32 {
                assert!(!all.needs(&shard, &Ask::Group(g)).unwrap().is_empty());
            }
            let tiles = shard.root.header.tile_count;
            assert!(
                tiles == 0
                    || all.needs(&shard, &Ask::Tiles(0, tiles)).unwrap().len()
                        == all.segments - all.pages
            );
        }
    }
}
