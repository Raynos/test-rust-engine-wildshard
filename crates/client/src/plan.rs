//! How a question about a zone is answered. The worker that has the zone open writes down everything the
//! answer takes: a [`Plan`]. With that, the zone's [`Kit`] and the packed bytes any worker can make the
//! answer, whether or not it has the zone open: [`Bench::make`]. So all loaders can work on one zone.

use bytemuck::{Pod, Zeroable, cast_slice, cast_slice_mut};
use format::codec::Decoder;
use format::coder::bc7;
use format::zone::Blocks;
use format::zone::today::{self, Maker, Order, Pack, Trouble};
use format::tight::Packer;
use format::{BAKED, Cluster, Model, NONE, PAGE_SIZE, PageEntry, PageHeader, PageLimits, SEGMENT_PAGES, Segment, U64, cluster_flags, page_kind};

use crate::ends;
use crate::ready::{GLOWS_AT, LARGE_GLOW};
use crate::zone::{
    COARSER_AT, MOST_KIDS, PAGES_AT, TEXTURES_AT, WEARS_AT, Wears, note_ball, patch, words as list_from,
};

/// Unpacked segments kept in case a neighbour is asked for next: up to 4 MiB. Segments of a
/// single page or tile have no neighbours, and aren't kept.
const KEPT_SEGMENTS: usize = 16;
/// Bytes of a zone file's opened groups that stay for the next page. Four loaders that take neighbours
/// together made a turn of 1,776 pages in a wide valley no faster with 8 MB each (2026-12-23).
const OPEN_GROUPS: usize = 4 << 20;
/// Set in the number of a segment of texture tiles.
pub const OF_TILES: u32 = 1 << 31;

/// Appends lists to a message between workers, each with its length before it.
fn put<T: Pod>(out: &mut Vec<u32>, list: &[T]) {
    out.push(list.len() as u32);
    out.extend_from_slice(cast_slice(list));
}

fn take<T: Pod>(from: &mut &[u32]) -> Option<Vec<T>> {
    let (n, rest) = from.split_first()?;
    let words = (*n as usize).checked_mul(size_of::<T>() / 4)?;
    let (list, rest) = rest.split_at_checked(words)?;
    *from = rest;
    Some(list_from(cast_slice(list)))
}

/// What all answers of one zone take. Small, and the same for as long as the zone's file is.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Kit {
    pub limits: PageLimits,
    /// For pages of copies: the ball round each model.
    pub balls: Vec<[f32; 4]>,
    /// How much is left of the distances at which copies end: `ends::share`.
    pub ends: f32,
    /// Only a zone file has one.
    pub today: today::Kit,
}

impl Kit {
    pub fn new(limits: PageLimits, models: &[Model], today: Option<today::Kit>, ends: f32) -> Kit {
        Kit {
            limits,
            balls: models.iter().map(|m| m.sphere).collect(),
            ends,
            today: today.unwrap_or_default(),
        }
    }

    pub fn to_words(&self) -> Vec<u32> {
        let l = &self.limits;
        let mut out = vec![l.groups, l.materials, l.spaces, l.models, l.movers, self.ends.to_bits()];
        put(&mut out, &self.balls);
        out.extend(self.today.to_words());
        out
    }

    pub fn from_words(words: &[u32]) -> Option<Kit> {
        let (&[groups, materials, spaces, models, movers, ends], rest) = words.split_first_chunk()?;
        let rest = &mut &*rest;
        Some(Kit {
            limits: PageLimits {
                groups,
                materials,
                spaces,
                models,
                movers,
            },
            balls: take(rest)?,
            ends: f32::from_bits(ends),
            today: today::Kit::from_words(rest)?,
        })
    }
}

/// One page of an answer.
#[derive(Clone, Debug, PartialEq)]
pub enum Sheet {
    /// It lies in a segment of a shard.
    Lies { number: u32, segment: Lying },
    /// It is made from packs.
    Made(Order),
}

/// A segment and its number, by which it is found again among those kept.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct Lying {
    pub segment: Segment,
    pub number: u32,
}

/// What a group needs besides its pages.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Around {
    pub group: u32,
    /// The first of its parts, or `NONE` for the zone's own shape.
    pub first_part: u32,
    /// Finer groups, and the first part of each.
    pub kids: Vec<[u32; 8]>,
    pub kid_parts: Vec<u32>,
    pub textures: Vec<[u32; 3]>,
    pub coarser: Vec<[u32; 8]>,
}

/// Everything that an answer takes but the bytes of the file.
#[derive(Clone, Debug, PartialEq)]
pub enum Plan {
    /// Pages of a group with what is around it, or its near pages without.
    Pages {
        around: Option<Around>,
        pages: Vec<(PageEntry, Sheet)>,
        /// They are packed on arrival, but for pages of copies: `format::tight`.
        tight: bool,
    },
    /// Texture tiles, one after another, in the blocks that the card reads.
    Tiles(Vec<TileFrom>, Blocks),
}

/// One texture tile.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum TileFrom {
    /// Texels that are `numbers` aren't in blocks, whatever the card reads.
    Lies {
        number: u32,
        segment: Lying,
        numbers: bool,
    },
    Pack(Pack),
}

const PAGES: u32 = 0;
const NEAR: u32 = 1;
const TILES: u32 = 2;
/// `PAGES` and `NEAR`, packed.
const PACKED: u32 = 3;
const NEAR_PACKED: u32 = 4;

impl Plan {
    pub fn put(&self, out: &mut Vec<u32>) {
        match self {
            Plan::Pages { around, pages, tight } => {
                out.push(match (around.is_some(), *tight) {
                    (true, false) => PAGES,
                    (true, true) => PACKED,
                    (false, false) => NEAR,
                    (false, true) => NEAR_PACKED,
                });
                if let Some(a) = around {
                    out.extend([a.group, a.first_part]);
                    put(out, &a.kids);
                    put(out, &a.kid_parts);
                    put(out, &a.textures);
                    put(out, &a.coarser);
                }
                out.push(pages.len() as u32);
                for (entry, sheet) in pages {
                    out.extend_from_slice(cast_slice(&[*entry]));
                    match sheet {
                        Sheet::Lies { number, segment } => {
                            out.extend([0, *number]);
                            out.extend_from_slice(cast_slice(&[*segment]));
                        }
                        Sheet::Made(order) => {
                            out.push(1);
                            order.put(out);
                        }
                    }
                }
            }
            Plan::Tiles(tiles, blocks) => {
                out.extend([TILES, (*blocks == Blocks::Bc7) as u32, tiles.len() as u32]);
                for t in tiles {
                    match t {
                        TileFrom::Lies {
                            number,
                            segment,
                            numbers,
                        } => {
                            out.extend([if *numbers { 2 } else { 0 }, *number]);
                            out.extend_from_slice(cast_slice(&[*segment]));
                        }
                        TileFrom::Pack(pack) => {
                            out.push(1);
                            out.extend_from_slice(cast_slice(&[*pack]));
                        }
                    }
                }
            }
        }
    }

    /// Reads what `put` wrote, and moves `from` past it.
    pub fn take(from: &mut &[u32]) -> Option<Plan> {
        fn one<T: Pod>(from: &mut &[u32]) -> Option<T> {
            let (words, rest) = from.split_at_checked(size_of::<T>() / 4)?;
            *from = rest;
            Some(bytemuck::pod_read_unaligned(cast_slice(words)))
        }
        let what: u32 = one(from)?;
        if what == TILES {
            let blocks = if one::<u32>(from)? == 0 { Blocks::Astc } else { Blocks::Bc7 };
            let count: u32 = one(from)?;
            let tile = |_| {
                Some(match one::<u32>(from)? {
                    1 => TileFrom::Pack(one(from)?),
                    how => TileFrom::Lies {
                        number: one(from)?,
                        segment: one(from)?,
                        numbers: how == 2,
                    },
                })
            };
            let tiles = (0..count).map(tile).collect::<Option<_>>()?;
            return Some(Plan::Tiles(tiles, blocks));
        }
        let around = match what {
            PAGES | PACKED => Some(Around {
                group: one(from)?,
                first_part: one(from)?,
                kids: take(from)?,
                kid_parts: take(from)?,
                textures: take(from)?,
                coarser: take(from)?,
            }),
            _ => None,
        };
        let count: u32 = one(from)?;
        let page = |_| {
            let entry = one(from)?;
            let sheet = match one::<u32>(from)? {
                0 => Sheet::Lies {
                    number: one(from)?,
                    segment: one(from)?,
                },
                _ => Sheet::Made(Order::take(from)?),
            };
            Some((entry, sheet))
        };
        let pages = (0..count).map(page).collect::<Option<_>>()?;
        Some(Plan::Pages { around, pages, tight: what == PACKED || what == NEAR_PACKED })
    }

    /// Hands over each stretch of the file that it takes: its first byte and its length. Some may come twice.
    pub fn reads(&self, mut each: impl FnMut(u64, u32)) {
        let lying = |l: &Lying| (l.segment.offset.get(), l.segment.stored);
        let pack = |p: &Pack| (p.at.get(), p.len);
        let mut all = |(from, len)| each(from, len);
        match self {
            Plan::Pages { pages, .. } => pages.iter().for_each(|(_, sheet)| match sheet {
                Sheet::Lies { segment, .. } => all(lying(segment)),
                Sheet::Made(order) => order.packs.iter().for_each(|p| all(pack(p))),
            }),
            Plan::Tiles(tiles, _) => tiles.iter().for_each(|t| match t {
                TileFrom::Lies { segment, .. } => all(lying(segment)),
                TileFrom::Pack(p) => all(pack(p)),
            }),
        }
    }
}

/// Why an answer couldn't be made.
#[derive(Clone, Debug, PartialEq)]
pub struct Wrong {
    pub why: String,
    /// The bytes of the file from here on aren't what they should be.
    pub at: Option<u64>,
}

impl From<String> for Wrong {
    fn from(why: String) -> Wrong {
        Wrong { why, at: None }
    }
}
impl From<&str> for Wrong {
    fn from(why: &str) -> Wrong {
        why.to_string().into()
    }
}

/// Fills a buffer from this byte of the file on.
pub type Read<'a> = dyn FnMut(u64, &mut [u8]) -> Result<(), String> + 'a;

/// What a worker unpacks with. One for all zones: what it unpacked last stays for the next answer.
pub struct Bench {
    decoder: Decoder,
    /// A segment as the file has it.
    stored: Vec<u8>,
    /// The zone, the segment's number and its pages, last used first.
    kept: Vec<([u32; 2], Vec<u32>)>,
    maker: Maker,
    packer: Packer,
}

impl Default for Bench {
    fn default() -> Bench {
        let mut maker = Maker::default();
        maker.room = OPEN_GROUPS;
        Bench {
            decoder: Decoder::default(),
            stored: Vec::new(),
            kept: Vec::new(),
            maker,
            packer: Packer::default(),
        }
    }
}

impl Bench {
    /// Makes an answer. `zone` is a number that no other zone has here.
    pub fn make(
        &mut self,
        zone: u32,
        kit: &Kit,
        plan: &Plan,
        read: &mut Read<'_>,
    ) -> Result<Vec<u32>, Wrong> {
        let mut at = None;
        let read =
            &mut |from: u64, out: &mut [u8]| read(from, out).inspect_err(|_| at = Some(from));
        let made = self.make_from(zone, kit, plan, read);
        made.map_err(|e| Wrong {
            at: e.at.or(at),
            ..e
        })
    }

    fn make_from(
        &mut self,
        zone: u32,
        kit: &Kit,
        plan: &Plan,
        read: &mut Read<'_>,
    ) -> Result<Vec<u32>, Wrong> {
        match plan {
            Plan::Pages { around, pages, tight } => {
                let mut out = vec![0u32; (PAGES_AT + pages.len() * PAGE_SIZE) / 4];
                let (head, room) = out.split_at_mut(PAGES_AT / 4);
                if let Some(a) = around {
                    write_head(head, a)?;
                }
                let (mut wears, mut glows) = (Wears::default(), false);
                let rooms = room.as_chunks_mut::<{ PAGE_SIZE / 4 }>().0;
                for (i, ((entry, sheet), to)) in pages.iter().zip(rooms).enumerate() {
                    let number = self.page(zone, kit, sheet, read, to)?;
                    let bad = |e: &dyn std::fmt::Display| format!("page {number}: {e}");
                    format::check_page(cast_slice(to), number, entry, &kit.limits)
                        .map_err(|e| bad(&e))?;
                    if let Some(a) = around {
                        let part = match a.first_part {
                            NONE => NONE,
                            first => first + i as u32,
                        };
                        patch(to, a, part, &mut wears).map_err(|e| bad(&e))?;
                        ends::in_page(to, &kit.balls, kit.ends);
                        note_ball(to, &kit.balls);
                        glows |= has_large_glow(to);
                    }
                    if *tight {
                        self.pack(to).map_err(|e| bad(&e))?;
                    }
                }
                head[WEARS_AT / 4..].copy_from_slice(&wears);
                head[GLOWS_AT] = glows.into();
                Ok(out)
            }
            Plan::Tiles(tiles, blocks) => {
                let mut out = vec![0u32; tiles.len() * PAGE_SIZE / 4];
                for (t, to) in tiles.iter().zip(out.as_chunks_mut::<{ PAGE_SIZE / 4 }>().0) {
                    match t {
                        TileFrom::Lies {
                            number,
                            segment,
                            numbers,
                        } => {
                            self.unpack(zone, segment, *number, read, to)?;
                            if *blocks == Blocks::Bc7 && !numbers {
                                let mut made = Vec::new();
                                bc7::from_astc(cast_slice(to), &mut made).map_err(|e| e.to_string())?;
                                cast_slice_mut(to).copy_from_slice(&made);
                            }
                        }
                        TileFrom::Pack(pack) => {
                            let made = self.maker.tile(pack, *blocks, read, cast_slice_mut(to));
                            made.map_err(|e| wrong(e, std::slice::from_ref(pack)))?;
                        }
                    }
                }
                Ok(out)
            }
        }
    }

    /// The page as the card gets it, if its shaders read packed ones.
    fn pack(&mut self, page: &mut [u32]) -> Result<(), String> {
        let page: &mut [u32; PAGE_SIZE / 4] = page.try_into().map_err(|_| "room for a page")?;
        self.packer.page(page).map_err(|e| e.to_string())
    }

    /// Makes one page, and returns its number.
    fn page(
        &mut self,
        zone: u32,
        kit: &Kit,
        sheet: &Sheet,
        read: &mut Read<'_>,
        to: &mut [u32],
    ) -> Result<u32, Wrong> {
        match sheet {
            Sheet::Lies { number, segment } => {
                self.unpack(zone, segment, *number, read, to)?;
                Ok(*number)
            }
            Sheet::Made(order) => {
                let to = to.try_into().map_err(|_| "room for a page")?;
                let made = self.maker.page(zone, &kit.today, order, read, to);
                made.map_err(|e| wrong(e, &order.packs))?;
                Ok(order.page())
            }
        }
    }

    /// One page or tile of a segment.
    fn unpack(
        &mut self,
        zone: u32,
        l: &Lying,
        number: u32,
        read: &mut Read<'_>,
        to: &mut [u32],
    ) -> Result<(), Wrong> {
        let (s, name) = (&l.segment, [zone, l.number]);
        let kept = &mut self.kept;
        if let Some(i) = kept.iter().position(|k| k.0 == name) {
            kept[..=i].rotate_right(1);
        } else {
            if [s.stored, s.raw]
                .iter()
                .any(|&n| n as usize > 2 * SEGMENT_PAGES * PAGE_SIZE)
            {
                return Err("length of a segment".into());
            }
            self.stored.resize(s.stored as usize, 0);
            read(s.offset.get(), &mut self.stored)?;
            let mut decode = |out: &mut [u32]| {
                let done = self.decoder.decode(s, &self.stored, cast_slice_mut(out));
                done.map_err(|e| Wrong {
                    why: e.to_string(),
                    at: Some(s.offset.get()),
                })
            };
            if s.page_count == 1 && s.first_page == number {
                return decode(to);
            }
            let mut pages = if kept.len() == KEPT_SEGMENTS {
                kept.pop().map(|k| k.1).unwrap_or_default()
            } else {
                Vec::new()
            };
            pages.resize(s.raw as usize / 4, 0);
            decode(&mut pages)?;
            kept.insert(0, (name, pages));
        }
        let at = number.wrapping_sub(s.first_page) as usize * PAGE_SIZE / 4;
        let page = kept[0].1.get(at..at + PAGE_SIZE / 4);
        to.copy_from_slice(page.ok_or("a page outside its segment")?);
        Ok(())
    }
}

/// Which bytes of the file a fault is about.
fn wrong(e: Trouble, packs: &[Pack]) -> Wrong {
    let at = match &e {
        Trouble::Piece(number, _) => packs.iter().find(|p| p.number == *number),
        _ => None,
    };
    Wrong {
        why: e.to_string(),
        at: at.map(|p| p.at.get()),
    }
}

/// The start of an answer: see `PAGES_AT`.
/// `ready::GLOWS_AT`, of a page that `patch` has been through and that isn't packed yet.
fn has_large_glow(page: &[u32]) -> bool {
    let (head, _) = page.split_at(size_of::<PageHeader>() / 4);
    let head: &PageHeader = &cast_slice(head)[0];
    if head.kind != page_kind::GEOMETRY {
        return false;
    }
    let at = head.cluster_offset as usize / 4;
    let words = size_of::<Cluster>() / 4 * head.cluster_count as usize;
    let others = cluster_flags::DOUBLE_SIDED | cluster_flags::MASK | cluster_flags::BLEND | cluster_flags::ADD;
    cast_slice::<u32, Cluster>(&page[at..at + words]).iter().any(|c| {
        c.triangle_count > 0 && c.material != BAKED && c.flags & (others | cluster_flags::UNLIT) == cluster_flags::UNLIT && c.radius >= LARGE_GLOW
    })
}

fn write_head(out: &mut [u32], a: &Around) -> Result<(), Wrong> {
    let most = [
        MOST_KIDS,
        (COARSER_AT - TEXTURES_AT) / 12,
        (WEARS_AT - COARSER_AT) / 32,
    ];
    let counts = [a.kids.len(), a.textures.len(), a.coarser.len()];
    if counts.iter().zip(most).any(|(n, most)| *n > most) {
        return Err("a group with too much around it".into());
    }
    let mut write = |at: usize, words: &[u32]| {
        out[at / 4..at / 4 + words.len()].copy_from_slice(words);
    };
    write(0, &counts.map(|n| n as u32));
    write(16, cast_slice(&a.kids));
    write(TEXTURES_AT, cast_slice(&a.textures));
    write(COARSER_AT, cast_slice(&a.coarser));
    Ok(())
}

/// Some questions about one zone with all the bytes that they take, for whichever worker has time.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Job {
    pub zone: u32,
    /// Each with the number of its question.
    pub plans: Vec<([u32; 2], Plan)>,
    /// First byte in the file, length, and where it lies in `bytes`. In the order of the file.
    places: Vec<Place>,
    pub bytes: Vec<u8>,
}

#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
struct Place {
    from: U64,
    len: u32,
    at: u32,
}

impl Job {
    /// Reads what the plans take. If that fails, says at which byte of the file.
    pub fn new(
        zone: u32,
        plans: Vec<([u32; 2], Plan)>,
        read: &mut Read<'_>,
    ) -> Result<Job, (u64, String)> {
        let mut all: Vec<(u64, u32)> = Vec::new();
        for (_, plan) in &plans {
            plan.reads(|from, len| all.push((from, len)));
        }
        all.sort_unstable();
        all.dedup();
        let size = all.iter().map(|a| a.1 as usize).sum();
        let (mut bytes, mut at) = (vec![0; size], 0);
        let mut places = Vec::with_capacity(all.len());
        for (from, len) in all {
            let to = at + len as usize;
            read(from, &mut bytes[at..to]).map_err(|e| (from, e))?;
            places.push(Place {
                from: U64::new(from),
                len,
                at: at as u32,
            });
            at = to;
        }
        Ok(Job {
            zone,
            plans,
            places,
            bytes,
        })
    }

    /// Everything but `bytes`, for the way to another worker.
    pub fn to_words(&self) -> Vec<u32> {
        let mut out = vec![self.zone];
        put(&mut out, &self.places);
        out.push(self.plans.len() as u32);
        for (question, plan) in &self.plans {
            out.extend(question);
            plan.put(&mut out);
        }
        out
    }

    pub fn from_words(words: &[u32], bytes: Vec<u8>) -> Option<Job> {
        let from = &mut &*words;
        let (&zone, rest) = from.split_first()?;
        *from = rest;
        let places = take(from)?;
        let (&count, rest) = from.split_first()?;
        *from = rest;
        let plan = |_| {
            let (&question, rest) = from.split_first_chunk()?;
            *from = rest;
            Some((question, Plan::take(from)?))
        };
        let plans = (0..count).map(plan).collect::<Option<_>>()?;
        from.is_empty().then_some(Job {
            zone,
            plans,
            places,
            bytes,
        })
    }

    /// Fills `out` as the file has it from byte `at` on.
    fn read(&self, at: u64, out: &mut [u8]) -> Result<(), String> {
        let i = self.places.binary_search_by_key(&at, |p| p.from.get()).ok();
        let bytes = i.and_then(|i| {
            let p = &self.places[i];
            let all = self.bytes.get(p.at as usize..)?.get(..p.len as usize)?;
            all.get(..out.len())
        });
        out.copy_from_slice(bytes.ok_or("bytes that didn't come with the job")?);
        Ok(())
    }

    /// Makes its answers, one after another.
    pub fn make(
        &self,
        bench: &mut Bench,
        kit: &Kit,
        mut each: impl FnMut([u32; 2], Result<Vec<u32>, Wrong>),
    ) {
        for (question, plan) in &self.plans {
            let read = &mut |at: u64, out: &mut [u8]| self.read(at, out);
            each(*question, bench.make(self.zone, kit, plan, read));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn lying(number: u32) -> Lying {
        Lying {
            segment: Segment {
                offset: U64::new(1_000 * number as u64),
                stored: 40,
                ..Zeroable::zeroed()
            },
            number,
        }
    }

    fn pages(around: Option<Around>) -> Plan {
        let tight = around.is_some();
        let page = |number| {
            let segment = lying(number);
            (PageEntry::zeroed(), Sheet::Lies { number, segment })
        };
        Plan::Pages {
            around,
            pages: vec![page(3), page(4)],
            tight,
        }
    }

    #[test]
    fn a_job_arrives_as_it_was_sent() {
        let around = Around {
            group: 7,
            first_part: NONE,
            kids: vec![[1; 8], [2; 8]],
            kid_parts: vec![NONE, 5],
            textures: vec![[3; 3]],
            coarser: vec![],
        };
        let tile = TileFrom::Lies {
            number: 9,
            segment: lying(4),
            numbers: true,
        };
        let plans = vec![
            ([1, 2], pages(Some(around))),
            ([1, 3], pages(None)),
            (
                [1, 4],
                Plan::Tiles(vec![tile, TileFrom::Pack(Pack::zeroed())], Blocks::Bc7),
            ),
        ];
        let mut asked = Vec::new();
        let read = &mut |at: u64, out: &mut [u8]| {
            asked.push((at, out.len()));
            out.fill((at / 1_000) as u8);
            Ok(())
        };
        let job = Job::new(77, plans, read).unwrap();
        // Everything once, though the plans share it, and in the order of the file.
        assert_eq!(asked, [(0, 0), (3_000, 40), (4_000, 40)]);
        let words = job.to_words();
        let same = Job::from_words(&words, job.bytes.clone()).unwrap();
        assert!(same == job);
        let mut out = [0; 40];
        same.read(4_000, &mut out).unwrap();
        assert_eq!(out, [4; 40]);
        assert!(same.read(4_001, &mut out).is_err());
        for n in 0..words.len() {
            assert!(Job::from_words(&words[..n], Vec::new()).is_none(), "{n}");
        }
    }

    /// A shader for packed pages would read a plain one as rubbish. So one that doesn't fit is an error, never handed on as it was.
    #[test]
    fn a_page_that_has_no_room_packed_is_refused() {
        let mut page = vec![0u32; PAGE_SIZE / 4];
        let (points, clusters) = (400u32, 12u32);
        let first = 16 + clusters * 16;
        (page[0], page[3]) = (format::page_kind::GEOMETRY as u32 | (1 << 8), clusters << 16);
        (page[4], page[5]) = (64 | ((first * 4) << 16), ((first + points * 5) * 4) | (points << 16));
        page[6] = clusters;
        for c in 0..clusters {
            let at = 16 + c as usize * 16;
            (page[at + 11], page[at + 12]) = (c | c << 10 | c << 22, 64 | 1 << 8);
        }
        // Every point ends far off, in one that no other cluster has, and all their numbers are wide.
        for p in 0..points {
            let at = (first + p * 5) as usize;
            let any = |k: u32| (p * 5 + k).wrapping_mul(0x9e37_79b1);
            (0..5).for_each(|k| page[at + k as usize] = any(k));
            page[at + 1] = any(1) & 0x3f_ffff | ((p * 7 + 90) % points) << 22;
        }
        let plain = page.clone();
        assert!(Bench::default().pack(&mut page).is_err());
        assert!(page == plain);
    }

    #[test]
    fn a_kit_arrives_as_it_was_sent() {
        let kit = Kit {
            limits: PageLimits {
                groups: 1,
                materials: 2,
                spaces: 3,
                models: 4,
                movers: 5,
            },
            balls: vec![[1.0, 2.0, 3.0, 4.0]],
            ends: 0.5,
            today: Default::default(),
        };
        assert_eq!(Kit::from_words(&kit.to_words()), Some(kit));
    }

    #[test]
    fn what_cannot_be_read_says_where() {
        let read = &mut |_: u64, _: &mut [u8]| Err("gone".to_string());
        let wrong = Bench::default().make(1, &Kit::default(), &pages(None), read);
        let wrong = wrong.unwrap_err();
        assert_eq!((&wrong.why[..], wrong.at), ("gone", Some(3_000)));
    }
}
