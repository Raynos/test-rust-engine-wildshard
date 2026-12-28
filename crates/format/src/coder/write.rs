//! For the cook: packs with tables. The tables themselves are made by `crates/cook/examples/tables.rs`.

use super::{BITS, CONTEXTS, Coder, FAMILIES, Loss, OF_GROUPS, OF_LINKED, OF_PANELS, OF_PICTURES, OF_SOLIDS, SCALE, SETS, TOKENS, Tables, first, linked, model, panels, picture, solid};
use crate::group::Group;
use crate::read::{Error, Result};
use std::ops::Range;

/// Everything of a pack, before it is known which tables suit it.
#[derive(Clone, Debug, Default)]
pub struct Written {
    /// Contexts and tokens, in order.
    pub tokens: Vec<(u16, u8)>,
    plain: Vec<u8>,
    held: u32,
    n: u32,
    loss: Loss,
}
impl Coder for Written {
    fn token(&mut self, context: usize, v: u32) -> u32 {
        self.tokens.push((context as u16, v as u8));
        v
    }
    fn bits(&mut self, v: u32, n: u32) -> u32 {
        self.held |= v << self.n;
        self.n += n;
        while self.n >= 8 {
            self.plain.push(self.held as u8);
            self.held >>= 8;
            self.n -= 8;
        }
        v
    }
    fn loss(&self) -> Loss {
        self.loss
    }
}
impl Written {
    /// A group, or a near part if `base` is there: the group whose near part it is, as readers have it.
    pub fn group(g: &Group, base: Option<&Group>, loss: Loss) -> Result<Self> {
        g.check()?;
        let mut w = Self { loss, ..Default::default() };
        let mut to = Group::default();
        match base {
            None => drop(model::group(&mut w, Some(g), &mut to)?),
            Some(b) => model::near(&mut w, Some(g), b, &model::walk(b)?, &mut to)?,
        }
        w.holds(g, &to)
    }
    /// The same by [`linked`]: for `packing::LINKED` if `above` is there, else for `packing::LEARNT`.
    pub fn linked(g: &Group, base: Option<&Group>, above: Option<&[linked::Above]>) -> Result<Self> {
        g.check()?;
        let mut w = Self::default();
        let mut to = Group::default();
        match base {
            None => drop(linked::group(&mut w, Some(g), above, &mut to)?),
            Some(b) => linked::near(&mut w, Some(g), b, &linked::walk(b)?, &mut to)?,
        }
        w.holds(g, &to)
    }
    fn holds(self, g: &Group, to: &Group) -> Result<Self> {
        // `to` is what readers will have. A near part's clusters have parts, points and a uv unit, no more.
        let all = (&to.clusters, &to.corners, &to.textures, &to.slots, to.ranges, to.points.len());
        let same = all == (&g.clusters, &g.corners, &g.textures, &g.slots, g.ranges, g.points.len());
        if !same || self.loss == Loss::default() && to.points != g.points {
            return Err(Error::Bad("group that packs with tables can't hold"));
        }
        Ok(self)
    }
    /// Rectangles on walls. An error if a reader wouldn't get the very same.
    pub fn panels(p: &panels::Panels) -> Result<Self> {
        let mut w = Self::default();
        if panels::panels(&mut w, Some(p))? != *p {
            return Err(Error::Bad("panels that a pack can't hold"));
        }
        Ok(w)
    }
    pub fn solid(page: &solid::Triangles) -> Result<Self> {
        let mut w = Self::default();
        solid::page(&mut w, Some(page))?;
        Ok(w)
    }

    /// A tile. Also what readers get: its numbers, and the level of each.
    pub fn picture<S: picture::Source>(s: S, learnt: &picture::Learnt) -> Result<(Self, picture::Picture, Vec<u8>)> {
        let mut w = Self::default();
        let (p, levels) = picture::picture(&mut w, s, learnt)?;
        Ok((w, p, levels))
    }

    /// The best set for each kind of number.
    pub fn choose(&self, t: &Tables, families: Range<usize>) -> Vec<u8> {
        let mut count = vec![0u32; CONTEXTS * TOKENS];
        self.tokens.iter().for_each(|&(c, v)| count[c as usize * TOKENS + v as usize] += 1);
        let cost = |set: usize, family: usize| -> f64 {
            let of = first(family)..first(family) + FAMILIES[family];
            of.map(|c| {
                let table = t.table(set as u8, c);
                let n = &count[c * TOKENS..][..TOKENS];
                let bits = n.iter().zip(&table.token).filter(|(n, _)| **n > 0);
                bits.map(|(n, of)| *n as f64 * (SCALE as f64 / (of & 0xffff) as f64).log2()).sum::<f64>()
            })
            .sum()
        };
        let best = |f| (0..SETS).map(|s| (cost(s, f), s)).min_by(|a, b| a.0.total_cmp(&b.0)).map_or(0, |b| b.1 as u8);
        families.map(best).collect()
    }

    fn pack(mut self, t: &Tables, families: Range<usize>, out: &mut Vec<u8>) -> Result<()> {
        if self.n > 0 {
            self.plain.push(self.held as u8);
        }
        let sets = self.choose(t, families.clone());
        let len = u16::try_from(self.plain.len()).map_err(|_| Error::Bad("too much for one pack"))?;
        let mut family = [0; CONTEXTS];
        for f in families.clone() {
            family[first(f)..][..FAMILIES[f]].fill(f - families.start);
        }
        // rANS writes from the last token to the first.
        let (mut words, mut state): (Vec<u16>, _) = (vec![], [1u32 << 16; 2]);
        for (i, &(c, v)) in self.tokens.iter().enumerate().rev() {
            let of = t.table(sets[family[c as usize]], c as usize).token[v as usize];
            let (share, from) = (of & 0xffff, of >> 16);
            let x = &mut state[i & 1];
            if *x as u64 >= (share as u64) << (32 - BITS) {
                words.push(*x as u16);
                *x >>= 16;
            }
            *x = ((*x / share) << BITS) + *x % share + from;
        }
        // The reader's first token is that of `state[0]`, and then they take turns.
        out.extend(sets.chunks(2).map(|s| s[0] | s.get(1).unwrap_or(&0) << 4));
        out.extend(len.to_le_bytes());
        out.extend(&self.plain);
        out.extend(state.iter().flat_map(|x| x.to_le_bytes()));
        out.extend(words.iter().rev().flat_map(|w| w.to_le_bytes()));
        Ok(())
    }
    pub fn pack_group(self, t: &Tables) -> Result<Vec<u8>> {
        let mut out = vec![];
        self.pack(t, OF_GROUPS, &mut out)?;
        Ok(out)
    }
    pub fn pack_linked(self, t: &Tables) -> Result<Vec<u8>> {
        let mut out = vec![];
        self.pack(t, OF_LINKED, &mut out)?;
        Ok(out)
    }
    pub fn pack_panels(self, t: &Tables) -> Result<Vec<u8>> {
        let mut out = vec![];
        self.pack(t, OF_PANELS, &mut out)?;
        Ok(out)
    }
    pub fn pack_picture(self, t: &Tables) -> Result<Vec<u8>> {
        let mut out = vec![];
        self.pack(t, OF_PICTURES, &mut out)?;
        Ok(out)
    }
    /// With its mark, as `Solid::unpack` takes it.
    pub fn pack_solid(self, t: &Tables) -> Result<Vec<u8>> {
        let mut out = vec![solid::MARK];
        self.pack(t, OF_SOLIDS, &mut out)?;
        Ok(out)
    }
}
