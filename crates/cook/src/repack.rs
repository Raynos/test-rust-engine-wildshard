//! Packs a finished file's pages anew, as `segment_runs` cuts them now. Nothing in
//! a page changes, so the zone need not be cooked again.

use crate::pages::{number_segments, segments};
use format::codec::filter_page;
use format::read::Shard;
use format::write::{PackedSegment, ShardParts};
use format::{PAGE_SIZE, codec_id};
use rayon::prelude::*;

pub fn repack(file: &[u8]) -> Result<Vec<u8>, String> {
    pack_anew(file, false)
}

/// Every page and every tile in a segment of its own, for a page that keeps them packed on the
/// player's disk and unpacks one at a time. Files grow by about 6%.
pub fn repack_alone(file: &[u8]) -> Result<Vec<u8>, String> {
    pack_anew(file, true)
}

fn alone(raw: &[u8], codec: u8, tier: impl Fn(usize) -> u8 + Sync) -> Vec<PackedSegment> {
    let pack = |(i, page): (usize, &[u8])| {
        let mut filtered = Vec::new();
        if codec == codec_id::FILTER_ZSTD {
            filter_page(page, &mut filtered);
        } else {
            filtered.extend_from_slice(page);
        }
        let stored = zstd::bulk::compress(&filtered, 19).expect("zstd into memory");
        // A page always stays filtered; a tile that doesn't get smaller is kept as it is.
        let as_it_is = codec == codec_id::ZSTD && stored.len() >= page.len();
        let (stored, codec) = if as_it_is { (page.to_vec(), codec_id::RAW) } else { (stored, codec) };
        PackedSegment { stored, codec, page_count: 1, tier: tier(i) }
    };
    raw.par_chunks_exact(PAGE_SIZE).enumerate().map(pack).collect()
}

fn pack_anew(file: &[u8], single: bool) -> Result<Vec<u8>, String> {
    let text = |e: format::read::Error| e.to_string();
    // Tables are read in place, so the bytes must lie as aligned as in a mapped file.
    let old = aligned(file);
    let old = Shard::parse(bytemuck::cast_slice(&old).get(..file.len()).unwrap()).map_err(text)?;
    let mut parts = ShardParts::of(&old).map_err(text)?;
    if parts.write().map_err(text)? != file {
        return Err("this file holds something that would be lost: cook it again instead".into());
    }
    let pages = old.decode_all_pages().map_err(text)?;
    let tiles = old.decode_all_tiles().map_err(text)?;
    let tiers: Vec<u8> = parts.pages.iter().map(|p| p.tier).collect();
    if single {
        parts.pages.iter_mut().enumerate().for_each(|(i, p)| p.segment = i as u32);
        parts.segments = alone(&pages, codec_id::FILTER_ZSTD, |i| tiers[i]);
        parts.tile_segments = alone(&tiles, codec_id::ZSTD, |_| 0);
    } else {
        number_segments(&mut parts.pages);
        parts.segments = segments(&parts.pages, &pages);
    }
    let new = parts.write().map_err(text)?;
    let copy = aligned(&new);
    let back = Shard::parse(bytemuck::cast_slice(&copy).get(..new.len()).unwrap()).map_err(text)?;
    if back.decode_all_pages().map_err(text)? != pages {
        return Err("the pages came out different".into());
    }
    if back.decode_all_tiles().map_err(text)? != tiles {
        return Err("the tiles came out different".into());
    }
    // With the old segments put back it must be the old file, to the last byte.
    let mut parts = ShardParts::of(&back).map_err(text)?;
    let before = ShardParts::of(&old).map_err(text)?;
    parts.pages.iter_mut().zip(&before.pages).for_each(|(p, b)| p.segment = b.segment);
    (parts.segments, parts.tile_segments) = (before.segments, before.tile_segments);
    if parts.write().map_err(text)? != file {
        return Err("something besides the pages and tiles changed".into());
    }
    Ok(new)
}

fn aligned(file: &[u8]) -> Vec<u128> {
    let mut words = vec![0u128; file.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..file.len()].copy_from_slice(file);
    words
}
