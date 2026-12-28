//! Packs with tables that lie outside them (`packing::TABLES`). zstd meets each group knowing nothing.
//! Here the reader brings along how often each number occurs, learnt once from all zones.
//!
//! [`model`] and [`solid`] say what a number is guessed from, and in which context the difference is
//! written. One description serves the writer, the counter and the reader, so they can't disagree. This
//! file turns those differences into bits: a token by rANS, and the lower bits of large ones as they are.
//!
//! - **The guesses are part of the format.** Whoever changes one takes a new number in `packing`.
//! - **Every machine must guess alike.** So nothing here may use `exp`, `ln`, `log2`, `powf`, `sin` or a
//!   fused multiply and add: they differ in the last bit. `+ - * /`, `sqrt` and `round` don't.

pub mod astc;
pub mod bc7;
pub mod floor;
pub mod grain;
pub mod linked;
pub mod model;
pub mod panels;
pub mod picture;
pub mod solid;
pub mod write;

use crate::group::Group;
use crate::read::{Error, Result};
use std::sync::OnceLock;

/// How many contexts the numbers of one kind have. A pack picks a set of tables for each kind.
/// Groups: triangles, places, normals, baked colours, light, uv, aims, author's values, heads, finished
/// light. Then solid pages: triangles, places. Then tiles: heads, numbers. Then those of groups once more, by [`linked`].
/// Then those of [`panels`]: heads, walls, ways, sides against the last ones, places and lengths, free corners, paints,
/// tones, extra values, baked colours.
pub const FAMILIES: [usize; 34] = [
    24, 18, 9, 22, 14, 22, 18, 38, 34, 22, 16, 10, 64, 102, 24, 54, 9, 22, 14, 37, 27, 38, 37, 22, 6, 6, 25, 18, 9, 12, 9, 6, 36, 8,
];
pub const OF_GROUPS: std::ops::Range<usize> = 0..10;
pub const OF_SOLIDS: std::ops::Range<usize> = 10..12;
pub const OF_PICTURES: std::ops::Range<usize> = 12..14;
pub const OF_LINKED: std::ops::Range<usize> = 14..24;
pub const OF_PANELS: std::ops::Range<usize> = 24..34;
/// The first context of a kind.
pub const fn first(family: usize) -> usize {
    let (mut i, mut sum) = (0, 0);
    while i < family {
        sum += FAMILIES[i];
        i += 1;
    }
    sum
}
pub const CONTEXTS: usize = first(FAMILIES.len());
/// Sets of tables for each kind.
pub const SETS: usize = 16;
pub const TOKENS: usize = 72;
const BITS: u32 = 11;
/// The shares of a table's tokens add up to this.
pub const SCALE: u32 = 1 << BITS;

const BAD: Error = Error::Decode("a pack with tables");

/// Takes a number and gives back what the reader will see.
pub trait Coder {
    /// False for one that only walks over a group that is known.
    const HEADS: bool = true;
    /// True for the reader: whoever calls it has no true values, and the compiler leaves out what they are for.
    const READS: bool = false;
    fn token(&mut self, context: usize, v: u32) -> u32;
    /// `n` is 16 at most.
    fn bits(&mut self, v: u32, n: u32) -> u32;
    fn loss(&self) -> Loss {
        Loss::default()
    }

    /// 0 to 15 are tokens. A larger one is its length and second bit, then the rest as plain bits.
    #[inline(always)]
    fn number(&mut self, context: usize, v: u32) -> u32 {
        let t = if v < 16 {
            v
        } else {
            let e = 31 - v.leading_zeros();
            16 + (e - 4) * 2 + (v >> (e - 1) & 1)
        };
        let t = self.token(context, t);
        if t < 16 {
            return t;
        }
        // Tokens end at 71, so this is 30 at most.
        let n = 3 + (t - 16) / 2;
        let low = n.min(16);
        let mut rest = self.bits(v & ((1 << low) - 1), low);
        if n > 16 {
            rest |= self.bits(v >> 16 & ((1 << (n - 16)) - 1), n - 16) << 16;
        }
        (2 | t & 1) << n | rest
    }
    #[inline(always)]
    fn signed(&mut self, context: usize, v: i32) -> i32 {
        let z = self.number(context, ((v << 1) ^ (v >> 31)) as u32);
        (z >> 1) as i32 ^ -((z & 1) as i32)
    }
    /// 32 bits as they are.
    fn word(&mut self, v: u32) -> u32 {
        self.bits(v & 0xffff, 16) | self.bits(v >> 16, 16) << 16
    }
}

/// How far the writer may let a look be from the truth, if a guess is that near. Zero loses nothing.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Loss {
    /// Baked colours and finished light, in 63rds.
    pub color: u8,
    /// The author's colours, in 255ths.
    pub author: u8,
    /// Either number of a normal, in 63rds.
    pub normal: u8,
}

/// Hands every number back.
#[derive(Clone, Copy, Debug, Default)]
pub struct Echo(pub Loss);
impl Coder for Echo {
    fn token(&mut self, _: usize, v: u32) -> u32 {
        v
    }
    fn bits(&mut self, v: u32, _: u32) -> u32 {
        v
    }
    fn loss(&self) -> Loss {
        self.0
    }
}

/// So many bits of a slot aren't in [`Table::near`].
const STEP: u32 = 3;

/// Of each token its share, and where it starts in the upper half. After the last one comes where all ends.
///
/// There are thousands of these and each loader has its own, so a table doesn't hold the token of each of the 2,048 slots, but of
/// every eighth. From there it is hardly ever further than one token: only the rarest have less than eight slots.
#[derive(Clone)]
struct Table {
    near: [u8; (SCALE >> STEP) as usize],
    token: [u32; TOKENS + 1],
}
impl Table {
    /// The shares add up to `SCALE`, and none is 0.
    fn new(shares: &Shares) -> Self {
        let mut t = Table { near: [0; (SCALE >> STEP) as usize], token: [SCALE << 16; TOKENS + 1] };
        let mut at = 0;
        for (i, n) in shares.iter().map(|n| *n as u32).enumerate() {
            t.token[i] = n | at << 16;
            // Those that begin with this token.
            t.near[at.div_ceil(1 << STEP) as usize..(at + n).div_ceil(1 << STEP) as usize].fill(i as u8);
            at += n;
        }
        t
    }
    /// The token that a slot belongs to, and what `token` says of it.
    #[inline(always)]
    fn find(&self, slot: u32) -> (u32, u32) {
        let mut v = self.near[((slot % SCALE) >> STEP) as usize] as usize;
        let mut of = self.token[v.min(TOKENS)];
        while let Some(&next) = self.token.get(v + 1)
            && next >> 16 <= slot
        {
            (v, of) = (v + 1, next);
        }
        (v as u32, of)
    }
}

/// The tables, ready to read with. About 0.6 KB for each different one.
pub struct Tables {
    /// The contexts that they are for.
    contexts: std::ops::Range<usize>,
    /// By set and context: which of `different`.
    of: Vec<u16>,
    different: Vec<Table>,
}

/// The version of the guesses and of the tables, which start with it: the number in `packing` that stands
/// for them. Solid pages have it as their first byte.
pub const VERSION: u8 = crate::zone::packing::TABLES;
/// Start of the blake3 of the tables of that version. New tables need a new number once a file with these is online.
pub const TABLES_HASH: &str = "a7cfaef0b0d0dfb17156461e8dbb2913";
pub const TABLES_FILE: &[u8] = include_bytes!("coder/tables.bin");
/// The same for `packing::LEARNT` and `packing::LINKED`.
pub const LINKED_VERSION: u8 = crate::zone::packing::LEARNT;
pub const LINKED_HASH: &str = "516a4f58deb5c720e0069fe8a6abac6e";
pub const LINKED_FILE: &[u8] = include_bytes!("coder/linked.bin");
/// The same for `packing::PANELS`.
pub const PANELS_VERSION: u8 = crate::zone::packing::PANELS;
pub const PANELS_HASH: &str = "80c41026fc5188b1c2c61a5ffafac735";
pub const PANELS_FILE: &[u8] = include_bytes!("coder/panels.bin");

/// How many of `SCALE` each token of a context has.
pub type Shares = [u16; TOKENS];
/// `count` of them out of zstd.
fn unpack_shares(packed: &[u8], count: usize) -> Result<Vec<Shares>> {
    let mut raw = vec![0; count * TOKENS * 2];
    let n = ruzstd::decoding::FrameDecoder::new().decode_all(packed, &mut raw).map_err(|_| BAD)?;
    if n != raw.len() {
        return Err(BAD);
    }
    let all: Vec<u16> = raw.as_chunks::<2>().0.iter().map(|b| u16::from_le_bytes(*b)).collect();
    Ok(all.as_chunks::<TOKENS>().0.to_vec())
}

impl Tables {
    /// Those that the numbers in `packing` stand for.
    pub fn ours() -> &'static Self {
        static OURS: OnceLock<Tables> = OnceLock::new();
        OURS.get_or_init(|| {
            let pictures = picture::Opener::ours().shares();
            Self::parse(TABLES_FILE, pictures).expect("tested")
        })
    }

    /// Those for [`linked`]. They are made when the first such pack comes.
    pub fn linked() -> &'static Self {
        static LINKED: OnceLock<Tables> = OnceLock::new();
        LINKED.get_or_init(|| Self::parse_linked(LINKED_FILE).expect("tested"))
    }
    pub fn parse_linked(file: &[u8]) -> Result<Self> {
        Self::parse_own(file, LINKED_VERSION, OF_LINKED)
    }
    /// Those for [`panels`].
    pub fn panels() -> &'static Self {
        static PANELS: OnceLock<Tables> = OnceLock::new();
        PANELS.get_or_init(|| Self::parse_panels(PANELS_FILE).expect("tested"))
    }
    pub fn parse_panels(file: &[u8]) -> Result<Self> {
        Self::parse_own(file, PANELS_VERSION, OF_PANELS)
    }
    fn parse_own(file: &[u8], number: u8, families: std::ops::Range<usize>) -> Result<Self> {
        let (version, packed) = file.split_at_checked(4).ok_or(BAD)?;
        if version != [number, 0, 0, 0] {
            return Err(BAD);
        }
        let contexts = first(families.start)..first(families.end);
        Self::from_shares(&unpack_shares(packed, SETS * contexts.len())?, families)
    }

    /// The version of the coder, then zstd of the shares of all tokens but those of pictures, as u16s by set
    /// and context. `pictures`: theirs, for fewer sets.
    pub fn parse(file: &[u8], pictures: &[Shares]) -> Result<Self> {
        const OTHERS: usize = first(OF_PICTURES.start);
        const PICTURES: usize = first(OF_PICTURES.end) - OTHERS;
        let (version, packed) = file.split_at_checked(4).ok_or(BAD)?;
        if version != [VERSION, 0, 0, 0] || pictures.is_empty() || !pictures.len().is_multiple_of(PICTURES) {
            return Err(BAD);
        }
        let others = unpack_shares(packed, SETS * OTHERS)?;
        let sets = others.chunks(OTHERS).zip(pictures.chunks(PICTURES).cycle());
        let all: Vec<Shares> = sets.flat_map(|(a, b)| a.iter().chain(b).copied()).collect();
        Self::from_shares(&all, 0..OF_PICTURES.end)
    }

    /// By set and context, for the contexts of these kinds.
    pub fn from_shares(shares: &[Shares], families: std::ops::Range<usize>) -> Result<Self> {
        let contexts = first(families.start)..first(families.end);
        if shares.len() != SETS * contexts.len() {
            return Err(BAD);
        }
        let mut known = std::collections::HashMap::new();
        let (mut of, mut different) = (Vec::with_capacity(shares.len()), Vec::new());
        for s in shares {
            if s.contains(&0) || s.iter().map(|v| *v as u32).sum::<u32>() != SCALE {
                return Err(BAD);
            }
            let n = *known.entry(s).or_insert_with(|| {
                different.push(Table::new(s));
                different.len() - 1
            });
            of.push(n as u16);
        }
        Ok(Self { contexts, of, different })
    }

    /// Bits that a token costs.
    pub fn cost(&self, set: u8, context: usize, token: usize) -> f32 {
        (SCALE as f32 / (self.table(set, context).token[token] & 0xffff).max(1) as f32).log2()
    }

    fn table(&self, set: u8, context: usize) -> &Table {
        &self.different[self.of[set as usize * self.contexts.len() + context - self.contexts.start] as usize]
    }

    /// Reads a group, or a near part if `base` is there: the group whose near part it is, which
    /// [`Group::check`] has passed. `to` is empty or half full after an error.
    pub fn read(&self, pack: &[u8], base: Option<&Group>, to: &mut Group) -> Result<()> {
        match base {
            None => self.read_base(pack, to).map(drop),
            Some(b) => self.read_near(pack, b, &Ways::of(b)?, to),
        }
    }

    /// Reads a group, and says how its points were come to, for [`Tables::read_near`].
    pub fn read_base(&self, pack: &[u8], to: &mut Group) -> Result<Ways> {
        let mut d = Decoder::new(self, pack, OF_GROUPS)?;
        let ways = model::group(&mut d, None, to)?;
        d.end()?;
        to.check()?;
        Ok(Ways::new(ways, to))
    }

    /// Reads a group of `packing::LEARNT`, or with `above` one of `packing::LINKED`: every coarser group that its slots
    /// name has to be there. These are the tables of [`Tables::linked`].
    pub fn read_linked(&self, pack: &[u8], above: Option<&[linked::Above]>, to: &mut Group) -> Result<Ways> {
        let mut d = Decoder::new(self, pack, OF_LINKED)?;
        let ways = linked::group(&mut d, None, above, to)?;
        d.end()?;
        to.check()?;
        Ok(Ways { of: Ways::sign(to), list: WayList::Linked(ways.into()) })
    }
    /// Reads a group of `packing::PANELS`. These are the tables of [`Tables::panels`].
    pub fn read_panels(&self, pack: &[u8], to: &mut Group) -> Result<()> {
        self.panels_of(pack)?.unfold(to)
    }
    pub fn panels_of(&self, pack: &[u8]) -> Result<panels::Panels> {
        let mut d = Decoder::new(self, pack, OF_PANELS)?;
        let p = panels::panels(&mut d, None)?;
        d.end()?;
        Ok(p)
    }
    /// Reads a near part of `packing::LEARNT`.
    pub fn read_near_linked(&self, pack: &[u8], base: &Group, ways: &Ways, to: &mut Group) -> Result<()> {
        let WayList::Linked(list) = &ways.list else { return Err(BAD) };
        if ways.of != Ways::sign(base) || list.len() != base.points.len() {
            return Err(BAD);
        }
        let mut d = Decoder::new(self, pack, OF_LINKED)?;
        linked::near(&mut d, None, base, list, to)?;
        d.end()?;
        to.check()
    }

    /// Reads a near part as [`Tables::read`] does, but needn't walk over its whole base again. `ways` are
    /// those of this very base: others are refused, or give another near part.
    pub fn read_near(&self, pack: &[u8], base: &Group, ways: &Ways, to: &mut Group) -> Result<()> {
        let WayList::Old(list) = &ways.list else { return Err(BAD) };
        if ways.of != Ways::sign(base) || list.len() != base.points.len() {
            return Err(BAD);
        }
        let mut d = Decoder::new(self, pack, OF_GROUPS)?;
        model::near(&mut d, None, base, list, to)?;
        d.end()?;
        to.check()
    }
}

/// How each point of a group was come to. Whoever keeps a group open may keep this beside it, so that
/// its near part opens sooner.
#[derive(Clone, Debug, PartialEq)]
pub struct Ways {
    list: WayList,
    /// Which clusters these are for: a way names points by their number in a cluster.
    of: u32,
}
/// Each coder has its own.
#[derive(Clone, Debug, PartialEq)]
enum WayList {
    Old(Box<[model::Way]>),
    Linked(Box<[linked::Way]>),
}
impl Ways {
    fn new(list: Vec<model::Way>, group: &Group) -> Self {
        Self { list: WayList::Old(list.into()), of: Self::sign(group) }
    }
    fn sign(group: &Group) -> u32 {
        group.clusters.iter().fold(0, |a: u32, c| (a ^ c.points as u32).wrapping_mul(0x9e37_79b1).rotate_left(13))
    }
    /// Those of a group that is open already, by a walk over all of it. It has passed [`Group::check`].
    pub fn of(group: &Group) -> Result<Self> {
        Ok(Self::new(model::walk(group)?, group))
    }
    /// The same for a near part of `packing::LEARNT`.
    pub fn of_linked(group: &Group) -> Result<Self> {
        Ok(Self { of: Self::sign(group), list: WayList::Linked(linked::walk(group)?.into()) })
    }
    /// Whether they are for `packing::LEARNT`.
    pub fn are_linked(&self) -> bool {
        matches!(self.list, WayList::Linked(_))
    }
    /// How much memory they take.
    pub fn bytes(&self) -> usize {
        match &self.list {
            WayList::Old(l) => size_of_val(&**l),
            WayList::Linked(l) => size_of_val(&**l),
        }
    }
}

/// Bytes before the plain bits: a set for each kind, 4 bits each, then how many bytes of plain bits.
const fn side(families: &std::ops::Range<usize>) -> usize {
    (families.end - families.start).div_ceil(2) + 2
}

/// Two states take turns, so that the processor can work on both at once. Reading past the end gives
/// zeros, and [`Decoder::end`] notices it. So whoever reads needs a limit on every count.
struct Decoder<'a> {
    state: [u32; 2],
    tables: [&'a Table; CONTEXTS],
    /// The words that the states take in.
    words: &'a [u8],
    at: usize,
    plain: &'a [u8],
    plain_at: usize,
    held: u64,
    n: u32,
}
impl<'a> Decoder<'a> {
    fn new(t: &'a Tables, pack: &'a [u8], families: std::ops::Range<usize>) -> Result<Self> {
        let (head, rest) = pack.split_at_checked(side(&families)).ok_or(BAD)?;
        let (sets, len) = head.split_at(head.len() - 2);
        let (plain, rest) = rest.split_at_checked(u16::from_le_bytes([len[0], len[1]]) as usize).ok_or(BAD)?;
        let (states, words) = rest.split_at_checked(8).ok_or(BAD)?;
        let word = |i: usize| u32::from_le_bytes([states[i], states[i + 1], states[i + 2], states[i + 3]]);
        let mut tables = [&t.different[0]; CONTEXTS];
        for (i, f) in families.enumerate() {
            let set = sets[i / 2] >> (i % 2 * 4) & 15;
            for (c, to) in tables.iter_mut().enumerate().skip(first(f)).take(FAMILIES[f]) {
                *to = t.table(set, c);
            }
        }
        Ok(Self { state: [word(0), word(4)], tables, words, at: 0, plain, plain_at: 0, held: 0, n: 0 })
    }
    /// All was read, and no more: a writer starts with these states and fills up with zeros. This finds
    /// packs that were cut, and most changes, but only the checksum of a pack finds them all.
    fn end(&self) -> Result<()> {
        let read = (self.plain_at * 8).checked_sub(self.n as usize).ok_or(BAD)?;
        let good = self.state == [1 << 16; 2]
            && self.at == self.words.len()
            && read.div_ceil(8) == self.plain.len()
            && self.held == 0;
        if good { Ok(()) } else { Err(BAD) }
    }
}
impl Coder for Decoder<'_> {
    const READS: bool = true;
    #[inline(always)]
    fn token(&mut self, context: usize, _: u32) -> u32 {
        let t = self.tables[context];
        let x = self.state[0];
        let s = x & (SCALE - 1);
        let (v, of) = t.find(s);
        let y = (of & 0xffff).wrapping_mul(x >> BITS).wrapping_add(s).wrapping_sub(of >> 16);
        // The next word is read whether it is needed or not, so there is no branch to guess wrong.
        let w = self.words.get(self.at..self.at + 2).map_or(0, |b| u16::from_le_bytes([b[0], b[1]]) as u32);
        let need = y < 1 << 16;
        self.at += need as usize * 2;
        self.state = [self.state[1], if need { y << 16 | w } else { y }];
        v
    }
    #[inline(always)]
    fn bits(&mut self, _: u32, n: u32) -> u32 {
        if self.n < n && let Some(b) = self.plain.get(self.plain_at..self.plain_at + 4) {
            self.held |= (u32::from_le_bytes([b[0], b[1], b[2], b[3]]) as u64) << self.n;
            self.plain_at += 4;
            self.n += 32;
        }
        while self.n < n {
            let b = self.plain.get(self.plain_at).copied().unwrap_or(0);
            self.held |= (b as u64) << self.n;
            self.plain_at += 1;
            self.n += 8;
        }
        let v = (self.held & ((1 << n) - 1)) as u32;
        self.held >>= n;
        self.n -= n;
        v
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Against a list of the token of every slot, for each table there is and for some that are as uneven as can be.
    #[test]
    fn every_slot_finds_its_token() {
        let own = |file: &[u8]| {
            let raw = ruzstd::decoding::StreamingDecoder::new(&file[4..]).map(|mut d| {
                let mut all = vec![];
                std::io::Read::read_to_end(&mut d, &mut all).unwrap();
                all.len() / 2 / TOKENS
            });
            unpack_shares(&file[4..], raw.unwrap()).unwrap()
        };
        let mut all: Vec<Shares> = [TABLES_FILE, LINKED_FILE, PANELS_FILE].into_iter().flat_map(own).collect();
        all.extend_from_slice(picture::Opener::ours().shares());
        for big in 0..TOKENS {
            let mut one = [1; TOKENS];
            one[big] = SCALE as u16 - (TOKENS as u16 - 1);
            all.push(one);
        }
        assert!(all.len() > 4_000);
        for shares in &all {
            let t = Table::new(shares);
            let slots = shares.iter().enumerate().flat_map(|(i, n)| std::iter::repeat_n(i as u32, *n as usize));
            let mut from = 0;
            for (slot, i) in slots.enumerate() {
                if slot > 0 && shares[..i as usize].iter().map(|n| *n as usize).sum::<usize>() == slot {
                    from = slot as u32;
                }
                assert_eq!(t.find(slot as u32), (i, u32::from(shares[i as usize]) | from << 16), "slot {slot}");
            }
        }
        assert!(size_of::<Table>() <= 548);
    }
}
