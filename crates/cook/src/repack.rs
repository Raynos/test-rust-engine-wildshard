//! Packs a finished file's pages anew, as `segment_runs` cuts them now. Nothing in
//! a page changes, so the zone need not be cooked again.

use crate::pages::{number_segments, segments};
use format::read::Shard;
use format::write::ShardParts;

pub fn repack(file: &[u8]) -> Result<Vec<u8>, String> {
    let text = |e: format::read::Error| e.to_string();
    // Tables are read in place, so the bytes must lie as aligned as in a mapped file.
    let old = aligned(file);
    let old = Shard::parse(bytemuck::cast_slice(&old).get(..file.len()).unwrap()).map_err(text)?;
    let mut parts = ShardParts::of(&old).map_err(text)?;
    if parts.write().map_err(text)? != file {
        return Err("this file holds something that would be lost: cook it again instead".into());
    }
    let pages = old.decode_all_pages().map_err(text)?;
    number_segments(&mut parts.pages);
    parts.segments = segments(&parts.pages, &pages);
    let new = parts.write().map_err(text)?;
    let copy = aligned(&new);
    let back = Shard::parse(bytemuck::cast_slice(&copy).get(..new.len()).unwrap()).map_err(text)?;
    if back.decode_all_pages().map_err(text)? != pages {
        return Err("the pages came out different".into());
    }
    Ok(new)
}

fn aligned(file: &[u8]) -> Vec<u128> {
    let mut words = vec![0u128; file.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..file.len()].copy_from_slice(file);
    words
}
