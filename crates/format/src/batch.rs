//! Placements of models in both forms. The records are those of old pages, `InstanceRun` and `Instance`.

use crate::group::RUN_WORDS;
use crate::read::{Error, Result};
use crate::types::{Instance, InstanceRun};
use crate::zone::{Unpacker, ZoneFile, join_lanes, split_lanes};
use bytemuck::{cast_slice, cast_slice_mut};

/// The first byte of a line form: the numbers of `group::Kind`, and this.
pub const PLACED: u8 = 2;
/// Words before the runs on the card.
pub const HEAD_WORDS: usize = 4;
/// `InstanceRun::flags` times so many metres: nearer than that the shader of the model hides all of it, a tree's coarser crown inside
/// its full one, so a copy that lies wholly nearer isn't drawn at all. 0, as in every older file: always drawn. It is told here
/// and not in types.rs, because each change there makes every player fetch all zones' tables again.
pub const SHOWN: f32 = 2.0;
/// `InstanceRun::thin_from` where `gone_at` is 0, so nothing thins these copies out: they stand in from afar for something that does,
/// and nearer than so many metres they aren't drawn, as long as that is wholly there (`stream::fulls`). 0, as in every older file:
/// drawn at every distance. An older page doesn't know it, and draws them at every distance too.
pub fn starts(r: &InstanceRun) -> Option<f32> {
    (r.gone_at <= 0.0 && r.thin_from > 0.0).then_some(r.thin_from)
}
pub(crate) const LINE_HEAD: usize = 12;
pub const MAX_RUNS: usize = 1024;
pub const MAX_PLACED: usize = 8192;

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Batch {
    /// The mover that carries all of them, or -1.
    pub mover: i32,
    pub runs: Vec<InstanceRun>,
    pub list: Vec<Instance>,
}

impl Batch {
    pub fn check(&self) -> Result<()> {
        const BAD: Error = Error::Bad("placements");
        if self.runs.len() > MAX_RUNS || self.list.len() > MAX_PLACED || self.mover < -1 {
            return Err(BAD);
        }
        for r in &self.runs {
            let end = r.first as usize + r.count as usize;
            if end > self.list.len() || !r.thin_from.is_finite() || !r.gone_at.is_finite() {
                return Err(BAD);
            }
        }
        if self.list.iter().any(|i| i.pos.iter().any(|v| !v.is_finite())) {
            return Err(BAD);
        }
        Ok(())
    }

    /// Appends the line form, not packed yet. [`Batch::write_whole`] writes a shorter one.
    pub fn write_line(&self, out: &mut Vec<u8>) -> Result<()> {
        self.check()?;
        let n = |n: usize| (n as u16).to_le_bytes();
        let (r, l, m) = (n(self.runs.len()), n(self.list.len()), self.mover.to_le_bytes());
        out.extend([PLACED, 0, r[0], r[1], l[0], l[1], 0, 0, m[0], m[1], m[2], m[3]]);
        split_lanes(cast_slice(&self.runs), size_of::<InstanceRun>(), out);
        split_lanes(cast_slice(&self.list), size_of::<Instance>(), out);
        Ok(())
    }

    pub fn read_line(&mut self, bytes: &[u8]) -> Result<()> {
        const SHORT: Error = Error::Short("placements");
        let (h, rest) = bytes.split_at_checked(LINE_HEAD).ok_or(SHORT)?;
        if h[0] != PLACED || h[1] > crate::places::WHOLE || h[6] != 0 || h[7] != 0 {
            return Err(Error::Bad("placements"));
        }
        let n = |a: usize| u16::from_le_bytes([h[a], h[a + 1]]) as usize;
        let (runs, list) = (n(2), n(4));
        if runs > MAX_RUNS || list > MAX_PLACED {
            return Err(Error::Bad("placements"));
        }
        self.mover = i32::from_le_bytes([h[8], h[9], h[10], h[11]]);
        if h[1] == crate::places::WHOLE {
            self.read_whole(rest, runs, list)?;
            return self.check();
        }
        let (a, b) = rest.split_at_checked(runs * size_of::<InstanceRun>()).ok_or(SHORT)?;
        if b.len() != list * size_of::<Instance>() {
            return Err(SHORT);
        }
        self.runs.clear();
        self.runs.resize(runs, InstanceRun::default());
        self.list.clear();
        self.list.resize(list, Instance::default());
        join_lanes(a, size_of::<InstanceRun>(), cast_slice_mut(&mut self.runs));
        join_lanes(b, size_of::<Instance>(), cast_slice_mut(&mut self.list));
        self.check()
    }

    /// Appends the card form: runs of 4 words, then placements of 8, to a whole KB. Returns the KB.
    pub fn write_card(&self, number: u16, out: &mut Vec<u32>) -> usize {
        let start = out.len();
        out.extend([
            self.runs.len() as u32 | (PLACED as u32) << 16,
            number as u32,
            self.list.len() as u32,
            self.mover as u32,
        ]);
        out.extend_from_slice(cast_slice(&self.runs));
        out.extend_from_slice(cast_slice(&self.list));
        out.resize(start + (out.len() - start).next_multiple_of(RUN_WORDS), 0);
        (out.len() - start) / RUN_WORDS
    }
}

/// How many copies in a zone say up to where their shader hides them: see [`SHOWN`].
pub fn hiding(z: &ZoneFile<'_>) -> Result<usize> {
    let (mut unpacker, mut batch, mut copies) = (Unpacker::default(), Batch::default(), 0);
    for (g, _) in z.groups.records.iter().enumerate().filter(|(_, r)| r.flags & crate::group_flags::BATCH != 0) {
        batch.read_line(z.group(g as u32, false, &mut unpacker)?)?;
        copies += batch.runs.iter().filter(|r| r.flags != 0).map(|r| r.count as usize).sum::<usize>();
    }
    Ok(copies)
}
