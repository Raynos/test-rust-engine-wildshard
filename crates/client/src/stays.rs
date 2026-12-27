//! What stays in memory of the front of a zone's file while the zone is open.
//!
//! A shard's own tables say where its pages lie, so all of it stays. The tables of a zone file are made up when it opens (see
//! `format::zone::today`), and nobody needs them after that: for a whole city they were 9 MB, of which 4 stay.

use std::sync::Arc;

use bytemuck::cast_slice;
use format::Shard;
use format::zone::today::Today;

use crate::front::aligned;
use crate::pieces::Rows;

pub enum Stays {
    /// It borrows from the words behind it, so it must be dropped first.
    Shard(Box<Shard<'static>>, #[allow(dead_code, reason = "the shard reads it")] Arc<Vec<u32>>),
    Zone(Box<Today>, Few),
}

/// All that questions need of the front of a zone file and that `Today` doesn't have.
pub struct Few {
    materials: u32,
    spaces: u32,
    solid: Bytes,
    fields: Bytes,
}

/// At an address that records can start at.
struct Bytes(Vec<u32>, usize);

impl Bytes {
    fn of(bytes: &[u8]) -> Bytes {
        Bytes(aligned(bytes), bytes.len())
    }
    fn get(&self) -> &[u8] {
        &cast_slice(&self.0)[..self.1]
    }
}

impl Few {
    pub fn of(shard: &Shard) -> Few {
        Few {
            materials: shard.materials.len() as u32,
            spaces: shard.spaces.len() as u32,
            solid: Bytes::of(shard.solid),
            fields: Bytes::of(shard.fields),
        }
    }
}

impl Stays {
    pub fn rows(&self) -> Rows<'_> {
        match self {
            Stays::Shard(shard, _) => Rows::Shard(shard),
            Stays::Zone(today, _) => Rows::Zone(today),
        }
    }

    pub fn today(&self) -> Option<&Today> {
        match self {
            Stays::Shard(..) => None,
            Stays::Zone(today, _) => Some(today),
        }
    }

    /// The tables of what is solid.
    pub fn solid(&self) -> &[u8] {
        match self {
            Stays::Shard(shard, _) => shard.solid,
            Stays::Zone(_, few) => few.solid.get(),
        }
    }

    /// The fields of plants, and how many materials and spaces there are, for `Fields::parse`.
    pub fn fields(&self) -> (&[u8], u32, u32) {
        match self {
            Stays::Shard(s, _) => (s.fields, s.materials.len() as u32, s.spaces.len() as u32),
            Stays::Zone(_, few) => (few.fields.get(), few.materials, few.spaces),
        }
    }

    /// How many bytes it takes.
    pub fn bytes(&self) -> usize {
        match self {
            Stays::Shard(_, words) => words.len() * 4,
            Stays::Zone(today, few) => today.bytes() + few.solid.1 + few.fields.1,
        }
    }
}
