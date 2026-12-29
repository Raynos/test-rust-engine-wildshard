//! A page of shapes packed tight, for the card alone: the zone's file and what is downloaded stay as they are. Whoever puts a page on
//! the card packs it, after its clusters are numbered and those of other groups are marked (`gpu::rows::number_clusters`, `SKIP`).
//!
//! Nothing is rounded: every point, end and triangle comes back as it was. Each number of a cluster's points takes only the bits that
//! lie between its lowest and its highest, all numbers of a point side by side. Header and records stay where they are, so whatever
//! chooses clusters reads them as before. What lies behind them changes:
//!
//! ```text
//! header    version 2; reserved0: words used; point_offset: byte where the tails start
//! records   16 words each, as before, but for word 11, bits 10 to 21: first word of the cluster's bits, from the page's start
//! tails     8 words for each cluster:
//!   0  bits of x, y, z, u, v: 5 each | of an end: 3 | of a triangle's corner: 3
//!   1  bits of r, g, b, glow, normal x, normal y, sun, sky: 4 each
//!   2  lowest x: 18 | lowest y, low 14
//!   3  lowest y, high 4 | lowest z: 18
//!   4  lowest u, v: 16 each
//!   5  lowest r, g, b, glow
//!   6  lowest normal x, y (each with its top bit turned over), sun, sky
//!   7  bits of a point: 8 | first bit of the points, from the cluster's first word: 12
//! bits      for each cluster that isn't left out: its triangles, three corners each; then its points, and behind them the points
//!           that they turn into and that aren't among them, all in the order x y z end u v, r g b glow, normal x y sun sky
//! ```
//!
//! A NEAR page is packed too, in blocks of 32 points, since it names no clusters. Its values are halves, and their bits are packed as
//! whole numbers:
//!
//! ```text
//! header    version 2; reserved0: words used
//! blocks    6 words for each 32 points:
//!   0 to 3  lowest colour r g b a, lowest extra x y z w, 16 bits each
//!   4       bits of r, g, b, a: 5 each | first word of the block's points, from the page's start: 12
//!   5       bits of x, y, z, w: 5 each
//! bits      the points of each block, all eight numbers side by side. A block starts a word
//! ```
//!
//! An end is a number in the cluster's own list, points first. Where every point of a cluster stays where it is, ends take no bits.
//! What lies behind the points turns into itself, whatever its end says.

use bytemuck::{cast_slice, cast_slice_mut};

use crate::read::{Error, Result};
use crate::types::{PageHeader, page_kind};
use crate::zone::today::PAGE_WORDS;

/// In the header of a page in this form.
pub const VERSION: u8 = 2;
pub const TAIL_WORDS: usize = 8;
/// Of a near page: points in a block, and words that say how they are packed.
pub const BLOCK_POINTS: usize = 32;
pub const BLOCK_WORDS: usize = 6;
const HEAD: usize = size_of::<PageHeader>() / 4;
const RECORD: usize = 16;
/// Numbers of a point that are packed, but for its end: x y z u v, then eight bytes.
const NUMBERS: usize = 13;
/// Turns a normal's two signed bytes into ones that grow from its lowest to its highest.
const SIGNS: u32 = 0x8080;

fn bits_of(v: u32) -> u32 {
    32 - v.leading_zeros()
}

/// A point's words as numbers that can be compared one by one.
#[inline(always)]
fn numbers(p: &[u32]) -> [u32; NUMBERS] {
    let [a, b, c, d, e] = [p[0], p[1], p[2], p[3] ^ SIGNS, p[4]];
    [
        a & 0x3ffff,
        a >> 18 | (b & 15) << 14,
        b >> 4 & 0x3ffff,
        e & 0xffff,
        e >> 16,
        c & 255,
        c >> 8 & 255,
        c >> 16 & 255,
        c >> 24,
        d & 255,
        d >> 8 & 255,
        d >> 16 & 255,
        d >> 24,
    ]
}

/// Puts numbers of a few bits one behind the other.
#[derive(Default)]
struct Bits {
    words: Vec<u32>,
    last: u64,
    has: u32,
}
impl Bits {
    #[inline(always)]
    fn put(&mut self, v: u32, n: u32) {
        self.last |= (v as u64) << self.has;
        self.has += n;
        if self.has >= 32 {
            self.words.push(self.last as u32);
            self.last >>= 32;
            self.has -= 32;
        }
    }
    /// The next one starts a word.
    fn close(&mut self) {
        if self.has > 0 {
            self.words.push(self.last as u32);
        }
        (self.last, self.has) = (0, 0);
    }
}

/// Packs pages. One for many of them: it keeps its room.
pub struct Packer {
    tails: Vec<[u32; TAIL_WORDS]>,
    blocks: Vec<[u32; BLOCK_WORDS]>,
    bits: Bits,
    /// The page's points that the cluster in hand needs, its own first.
    list: Vec<u16>,
    /// For each point of the page: which cluster counted it last, and its number there.
    seen: Box<[(u32, u32); 1024]>,
    round: u32,
}
impl Default for Packer {
    fn default() -> Self {
        Packer { tails: vec![], blocks: vec![], bits: Bits::default(), list: vec![], seen: Box::new([(0, 0); 1024]), round: 0 }
    }
}

impl Packer {
    /// Packs a page of shapes in its place, and says how many words it takes now. The clusters have to be numbered, and those without
    /// a triangle lose their points. After an error, which is only a page that would grow too large or isn't one, the page is as it was.
    pub fn shape(&mut self, page: &mut [u32; PAGE_WORDS]) -> Result<usize> {
        let head: PageHeader = cast_slice(&page[..HEAD])[0];
        if head.kind != page_kind::GEOMETRY || head.version >= VERSION || head.cluster_offset as usize != HEAD * 4 {
            return Err(Error::Bad("not a plain page of shapes"));
        }
        let count = head.cluster_count as usize;
        let tails_at = HEAD + count * RECORD;
        let bits_at = tails_at + count * TAIL_WORDS;
        let points = head.point_offset as usize / 4;
        let points = page.get(points..points + head.point_count as usize * 5).ok_or(Error::Bad("points of a page"))?;
        let triangles = head.triangle_offset as usize / 4;
        let triangles = page.get(triangles..triangles + head.triangle_count as usize).ok_or(Error::Bad("triangles of a page"))?;
        self.tails.clear();
        self.bits.words.clear();
        for c in page[HEAD..tails_at].as_chunks::<RECORD>().0 {
            let (first, n) = ((c[11] & 1023) as usize, (c[12] & 255) as usize);
            let (from, tris) = ((c[11] >> 10 & 4095) as usize, (c[12] >> 8 & 255) as usize);
            // Where the cluster's bits start goes into the last tail word's free bits, until the records are written.
            if tris == 0 {
                self.tails.push([0; TAIL_WORDS]);
                continue;
            }
            if n == 0 {
                return Err(Error::Bad("cluster points"));
            }
            let start = self.bits.words.len() as u32;
            let own = points.get(first * 5..(first + n) * 5).ok_or(Error::Bad("cluster points"))?.as_chunks::<5>().0;
            let tris = triangles.get(from..from + tris).ok_or(Error::Bad("cluster triangles"))?;
            self.round += 1;
            self.list.clear();
            let (mut low, mut high) = ([u32::MAX; NUMBERS], [0; NUMBERS]);
            let mut see = |p: &[u32]| {
                let v = numbers(p);
                for k in 0..NUMBERS {
                    low[k] = low[k].min(v[k]);
                    high[k] = high[k].max(v[k]);
                }
            };
            for (i, p) in own.iter().enumerate() {
                self.seen[first + i] = (self.round, i as u32);
                self.list.push((first + i) as u16);
                see(p);
            }
            let (mut stays, mut last_end) = (true, 0);
            for (i, p) in own.iter().enumerate() {
                let end = (p[1] >> 22) as usize;
                if self.seen[end].0 != self.round {
                    self.seen[end] = (self.round, self.list.len() as u32);
                    self.list.push(end as u16);
                    see(points.get(end * 5..end * 5 + 5).ok_or(Error::Bad("morph target"))?);
                }
                let number = self.seen[end].1;
                stays &= number == i as u32;
                last_end = last_end.max(number);
            }
            let wide: [u32; NUMBERS] = std::array::from_fn(|k| bits_of(high[k] - low[k]));
            let end = if stays { 0 } else { bits_of(last_end).max(1) };
            let corner = bits_of(n as u32 - 1);
            for t in tris {
                for k in 0..3 {
                    self.bits.put(t >> (8 * k) & 255, corner);
                }
            }
            let points_at = tris.len() as u32 * 3 * corner;
            for (i, &p) in self.list.iter().enumerate() {
                let p = &points[p as usize * 5..][..5];
                let v = numbers(p);
                (0..3).for_each(|k| self.bits.put(v[k] - low[k], wide[k]));
                // Behind the cluster's own points nobody asks for it.
                let to = if i < n && end > 0 { self.seen[(p[1] >> 22) as usize].1 } else { 0 };
                self.bits.put(to, end);
                (3..NUMBERS).for_each(|k| self.bits.put(v[k] - low[k], wide[k]));
            }
            self.bits.close();
            let bytes = |v: &[u32]| v[0] | v[1] << 8 | v[2] << 16 | v[3] << 24;
            let all: u32 = wide.iter().sum::<u32>() + end;
            self.tails.push([
                wide[0] | wide[1] << 5 | wide[2] << 10 | wide[3] << 15 | wide[4] << 20 | end << 25 | corner << 28,
                (0..8).fold(0, |w, k| w | wide[5 + k] << (4 * k)),
                low[0] | low[1] << 18,
                low[1] >> 14 | low[2] << 4,
                low[3] | low[4] << 16,
                bytes(&low[5..9]),
                bytes(&low[9..13]),
                all | points_at << 8 | start << 20,
            ]);
        }
        let used = bits_at + self.bits.words.len();
        if used > PAGE_WORDS {
            return Err(Error::Bad("a page that grows too large when it is packed"));
        }
        for (i, t) in self.tails.iter_mut().enumerate() {
            let word = &mut page[HEAD + i * RECORD + 11];
            let start = if t[7] == 0 { 0 } else { bits_at as u32 + (t[7] >> 20) };
            *word = *word & !(4095 << 10) | start << 10;
            t[7] &= 0xfffff;
        }
        page[tails_at..bits_at].copy_from_slice(cast_slice(&self.tails));
        page[bits_at..used].copy_from_slice(&self.bits.words);
        page[used..].fill(0);
        let head: &mut PageHeader = &mut cast_slice_mut(&mut page[..HEAD])[0];
        (head.version, head.reserved0, head.point_offset) = (VERSION, used as u16, tails_at as u16 * 4);
        Ok(used)
    }
}

/// A point's eight halves as numbers.
fn halves(p: &[u32]) -> [u32; 8] {
    std::array::from_fn(|k| p[k / 2] >> (16 * (k % 2)) & 0xffff)
}

impl Packer {
    /// Packs a near page in its place, and says how many words it takes now. After an error the page is as it was.
    pub fn near(&mut self, page: &mut [u32; PAGE_WORDS]) -> Result<usize> {
        let head: PageHeader = cast_slice(&page[..HEAD])[0];
        if head.kind != page_kind::NEAR || head.version >= VERSION || head.point_offset as usize != HEAD * 4 {
            return Err(Error::Bad("not a plain near page"));
        }
        let count = head.point_count as usize;
        let points = page.get(HEAD..HEAD + count * 4).ok_or(Error::Bad("near points of a page"))?.as_chunks::<4>().0;
        let bits_at = HEAD + count.div_ceil(BLOCK_POINTS) * BLOCK_WORDS;
        self.blocks.clear();
        self.bits.words.clear();
        for block in points.chunks(BLOCK_POINTS) {
            let (mut low, mut high) = ([u32::MAX; 8], [0; 8]);
            for p in block {
                let v = halves(p);
                for k in 0..8 {
                    low[k] = low[k].min(v[k]);
                    high[k] = high[k].max(v[k]);
                }
            }
            let wide: [u32; 8] = std::array::from_fn(|k| bits_of(high[k] - low[k]));
            let four = |v: &[u32]| v[0] | v[1] << 5 | v[2] << 10 | v[3] << 15;
            let start = bits_at + self.bits.words.len();
            if start >= PAGE_WORDS {
                return Err(Error::Bad("a near page that grows too large when it is packed"));
            }
            let two = |k: usize| low[k * 2] | low[k * 2 + 1] << 16;
            self.blocks.push([two(0), two(1), two(2), two(3), four(&wide[..4]) | (start as u32) << 20, four(&wide[4..])]);
            for p in block {
                let v = halves(p);
                (0..8).for_each(|k| self.bits.put(v[k] - low[k], wide[k]));
            }
            self.bits.close();
        }
        let used = bits_at + self.bits.words.len();
        if used > PAGE_WORDS {
            return Err(Error::Bad("a near page that grows too large when it is packed"));
        }
        page[HEAD..bits_at].copy_from_slice(cast_slice(&self.blocks));
        page[bits_at..used].copy_from_slice(&self.bits.words);
        page[used..].fill(0);
        let head: &mut PageHeader = &mut cast_slice_mut(&mut page[..HEAD])[0];
        (head.version, head.reserved0) = (VERSION, used as u16);
        Ok(used)
    }

    /// Packs a page of either kind. One of copies stays as it is.
    pub fn page(&mut self, page: &mut [u32; PAGE_WORDS]) -> Result<()> {
        match (page[0] & 255) as u8 {
            page_kind::GEOMETRY => self.shape(page).map(|_| ()),
            page_kind::NEAR => self.near(page).map(|_| ()),
            _ => Ok(()),
        }
    }
}

/// Near point `i` of a packed page, as the plain one has it.
pub fn near_point(page: &[u32], i: usize) -> [u32; 4] {
    let block = &page[HEAD + i / BLOCK_POINTS * BLOCK_WORDS..][..BLOCK_WORDS];
    let wide: [u32; 8] = std::array::from_fn(|k| block[4 + k / 4] >> (5 * (k % 4)) & 31);
    let mut at = (i % BLOCK_POINTS) as u32 * wide.iter().sum::<u32>();
    let v = wide.map(|n| {
        at += n;
        take(page, (block[4] >> 20) as usize, at - n, n)
    });
    std::array::from_fn(|k| block[k] + (v[k * 2] | v[k * 2 + 1] << 16))
}
/// Holds a packed near page against the plain one that it was made from. `false` if a bit differs.
pub fn same_near(plain: &[u32], packed: &[u32]) -> bool {
    let head: PageHeader = cast_slice(&plain[..HEAD])[0];
    let header = (0..HEAD).all(|k| match k {
        0 => packed[0] == plain[0] & !0xff00 | (VERSION as u32) << 8,
        6 => packed[6] & 0xffff == plain[6] & 0xffff,
        _ => packed[k] == plain[k],
    });
    header && (0..head.point_count as usize).all(|i| near_point(packed, i) == plain[HEAD + i * 4..][..4])
}

/// A whole page of shapes or near points packed, from its bytes. None: it is of another kind, or packed already.
pub fn packed(page: &[u8]) -> Option<Box<[u32; PAGE_WORDS]>> {
    let mut words = Box::new([0; PAGE_WORDS]);
    cast_slice_mut::<u32, u8>(&mut words[..]).get_mut(..page.len())?.copy_from_slice(page);
    let kinds = [page_kind::GEOMETRY, page_kind::NEAR].map(u32::from);
    let plain = kinds.contains(&(words[0] & 255)) && words[0] >> 8 & 255 != VERSION as u32;
    plain.then(|| Packer::default().page(&mut words).expect("the engine's own pages have room")).map(|_| words)
}

/// `n` bits, 0 to 32, from bit `bit` after a word on. The shaders do the same.
fn take(page: &[u32], word: usize, bit: u32, n: u32) -> u32 {
    let (i, s) = (word + (bit >> 5) as usize, bit & 31);
    let high = if s + n > 32 { page[i + 1] << (32 - s) } else { 0 };
    if n == 0 { 0 } else { (page[i] >> s | high) & u32::MAX >> (32 - n) }
}
/// The words of a cluster's tail, and where its bits start.
fn tail(page: &[u32], cluster: usize) -> ([u32; TAIL_WORDS], usize) {
    let at = (page[4] >> 16) as usize / 4 + cluster * TAIL_WORDS;
    (std::array::from_fn(|k| page[at + k]), (page[HEAD + cluster * RECORD + 11] >> 10 & 4095) as usize)
}

/// Point `i` in a cluster's own list, with zero for its end, and then the number of its end in that list.
pub fn point(page: &[u32], cluster: usize, i: u32) -> ([u32; 5], u32) {
    let (t, base) = tail(page, cluster);
    let mut at = (t[7] >> 8 & 4095) + i * (t[7] & 255);
    let mut next = |n: u32| {
        at += n;
        take(page, base, at - n, n)
    };
    let x = (t[2] & 0x3ffff) + next(t[0] & 31);
    let y = (t[2] >> 18 | (t[3] & 15) << 14) + next(t[0] >> 5 & 31);
    let z = (t[3] >> 4 & 0x3ffff) + next(t[0] >> 10 & 31);
    let wide = t[0] >> 25 & 7;
    let end = next(wide);
    let own = page[HEAD + cluster * RECORD + 12] & 255;
    let uv = t[4] + next(t[0] >> 15 & 31) + (next(t[0] >> 20 & 31) << 16);
    let mut four = |w: u32, low: u32| (0..4).fold(low, |v, k| v + (next(t[1] >> (4 * (w + k)) & 15) << (8 * k)));
    let look = four(0, t[5]);
    let light = four(4, t[6]) ^ SIGNS;
    ([x | y << 18, y >> 14 | z << 4, look, light, uv], if wide == 0 || i >= own { i } else { end })
}
/// The corners of a triangle: numbers of the cluster's points, a byte each.
pub fn triangle(page: &[u32], cluster: usize, t: u32) -> u32 {
    let (words, base) = tail(page, cluster);
    let n = words[0] >> 28 & 7;
    (0..3).fold(0, |v, k| v | take(page, base, (t * 3 + k) * n, n) << (8 * k))
}

/// Holds a packed page against the plain one that it was made from: every record, triangle, point and end of all clusters that aren't
/// left out. `false` if a bit differs.
pub fn same(plain: &[u32], packed: &[u32]) -> bool {
    let head: PageHeader = cast_slice(&plain[..HEAD])[0];
    let (points, triangles) = (head.point_offset as usize / 4, head.triangle_offset as usize / 4);
    let look = |p: usize| {
        let mut w: [u32; 5] = std::array::from_fn(|k| plain[points + p * 5 + k]);
        w[1] &= 0x3f_ffff;
        w
    };
    let header = (0..HEAD).all(|k| match k {
        0 => packed[0] == plain[0] & !0xff00 | (VERSION as u32) << 8,
        4 => packed[4] & 0xffff == plain[4] & 0xffff,
        6 => packed[6] & 0xffff == plain[6] & 0xffff,
        _ => packed[k] == plain[k],
    });
    header
        && (0..head.cluster_count as usize).all(|c| {
            let [a, b] = [plain, packed].map(|p| &p[HEAD + c * RECORD..][..RECORD]);
            let record = (0..RECORD).all(|k| if k == 11 { a[k] & !(4095 << 10) == b[k] & !(4095 << 10) } else { a[k] == b[k] });
            let (first, n) = ((a[11] & 1023) as usize, a[12] & 255);
            let (from, tris) = ((a[11] >> 10 & 4095) as usize, a[12] >> 8 & 255);
            // The page's number for each number in the cluster's list, so that two ends are one here if they are one there.
            let mut names = [None; 128];
            (0..n).for_each(|i| names[i as usize] = Some(first + i as usize));
            record
                && (tris == 0
                    || (0..tris).all(|t| triangle(packed, c, t) == plain[triangles + from + t as usize])
                        && (0..n).all(|i| {
                            let (own, end) = point(packed, c, i);
                            let to = (plain[points + (first + i as usize) * 5 + 1] >> 22) as usize;
                            let (there, stays) = point(packed, c, end);
                            let named = *names[end as usize].get_or_insert(to) == to;
                            own == look(first + i as usize) && there == look(to) && named && (end < n || stays == end)
                        })
                        && (n as usize..128).all(|k| names[k].is_none() || !names[..k].contains(&names[k])))
        })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::Cluster;

    /// A page with clusters of all sizes, numbered as the loader does. `spread`: how many bits its numbers have.
    fn page(clusters: &[(u8, u8)], spread: u32, stays: bool) -> [u32; PAGE_WORDS] {
        let mut out = [0; PAGE_WORDS];
        let mut last = 7u32;
        let mut any = |n: u32| {
            last = last.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            if n == 0 { 0 } else { last.rotate_left(9) >> (32 - n) }
        };
        let points: usize = clusters.iter().map(|c| c.0 as usize).sum();
        let tris: usize = clusters.iter().map(|c| c.1 as usize).sum();
        let at_points = HEAD + clusters.len() * RECORD;
        let at_tris = at_points + points * 5;
        let head = PageHeader {
            kind: page_kind::GEOMETRY,
            version: 1,
            cluster_count: clusters.len() as u16,
            cluster_offset: 64,
            point_offset: at_points as u16 * 4,
            triangle_offset: at_tris as u16 * 4,
            point_count: points as u16,
            triangle_count: tris as u16,
            ..Default::default()
        };
        out[..HEAD].copy_from_slice(cast_slice(&[head]));
        let (mut p, mut t) = (0, 0);
        for (i, &(n, m)) in clusters.iter().enumerate() {
            let c = Cluster { point_count: n, triangle_count: m, flags: any(32), ..Default::default() };
            let to = &mut out[HEAD + i * RECORD..][..RECORD];
            to.copy_from_slice(cast_slice(&[c]));
            to[11] = p as u32 | (t as u32) << 10 | (i as u32) << 22;
            for k in 0..n as usize {
                let v: [u32; 5] = std::array::from_fn(|_| any(32) & (u32::MAX >> (32 - spread)));
                let end = if stays { (p + k) as u32 } else { any(32) % points as u32 };
                let at = at_points + (p + k) * 5;
                out[at..at + 5].copy_from_slice(&v);
                out[at + 1] = v[1] & 0x3f_ffff | end << 22;
            }
            for k in 0..m as usize {
                out[at_tris + t + k] = (0..3).fold(0, |w, b| w | (any(16) % n as u32) << (8 * b));
            }
            (p, t) = (p + n as usize, t + m as usize);
        }
        out
    }

    #[test]
    fn a_packed_page_gives_the_same_words() {
        let mut packer = Packer::default();
        for spread in [1, 9, 20, 32] {
            for stays in [false, true] {
                let plain = page(&[(64, 96), (1, 1), (3, 1), (33, 40)], spread, stays);
                let mut packed = plain;
                let used = packer.shape(&mut packed).expect("room");
                assert!(same(&plain, &packed), "{spread} {stays}");
                assert_eq!(packed[6] >> 16, used as u32);
                assert!(packer.shape(&mut packed).is_err(), "a page is packed once");
            }
        }
    }

    #[test]
    fn a_near_page_gives_the_same_words() {
        for (count, spread) in [(0u32, 1), (1, 32), (32, 9), (33, 32), (700, 32), (1000, 5)] {
            let mut plain = [0; PAGE_WORDS];
            let head = PageHeader { kind: page_kind::NEAR, version: 1, point_offset: 64, point_count: count as u16, page: 9, ..Default::default() };
            plain[..HEAD].copy_from_slice(cast_slice(&[head]));
            let mut last = 3u32;
            for w in &mut plain[HEAD..HEAD + count as usize * 4] {
                last = last.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                *w = last.rotate_left(9) >> (32 - spread);
            }
            let mut packed = plain;
            let used = Packer::default().near(&mut packed).expect("room");
            assert!(same_near(&plain, &packed) && packed[6] >> 16 == used as u32, "{count} {spread}");
            if count > 1 {
                packed[used - 1] ^= 1;
                assert!(!same_near(&plain, &packed));
            }
            assert!(Packer::default().near(&mut packed).is_err(), "a page is packed once");
        }
    }

    #[test]
    fn a_wrong_bit_is_found() {
        let plain = page(&[(20, 20), (9, 8)], 32, false);
        let mut packed = plain;
        let used = Packer::default().shape(&mut packed).expect("room");
        let first = (packed[HEAD + 11] >> 10 & 4095) as usize;
        for at in [HEAD + 3, first, first + 40, used - 9] {
            let mut wrong = packed;
            wrong[at] ^= 1 << 5;
            assert!(!same(&plain, &wrong), "{at}");
        }
    }

    #[test]
    fn clusters_left_out_take_no_points_and_no_page_is_lost() {
        let mut plain = page(&[(64, 96), (64, 96)], 32, false);
        let mut both = plain;
        let whole = Packer::default().shape(&mut both).expect("room");
        plain[HEAD + RECORD + 12] &= !0xff00;
        let mut one = plain;
        let left = Packer::default().shape(&mut one).expect("room");
        assert!(same(&plain, &one) && left < whole);
        // Ends without number all over the page: more than it holds. Then it stays as it was.
        let full = page(&[(64, 40); 10], 32, false);
        let mut kept = full;
        assert!(Packer::default().shape(&mut kept).is_err());
        assert!(kept == full);
    }
}
