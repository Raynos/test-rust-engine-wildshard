//! What is solid: the shapes a flying camera, and later whoever walks, can't go through.
//!
//! In a file it is two optional chunks. `SOLI` has the tables: a [`SolidHead`], the pages,
//! the shapes of models, and which pages the copies on a page need. `SOLD` has the pages,
//! one zstd frame each, or a pack with tables ([`crate::coder::solid`]), so that each can be read on its
//! own.
//!
//! There are three kinds of page. [`LAND`] has triangles where they stand. [`SHAPES`] has
//! triangles of models, each model's round its own origin. [`COPIES`] says where models
//! stand. Triangles are in leaves of [`LEAF`] and copies in leaves of [`COPY_LEAF`], in such
//! an order that neighbours in the list are neighbours in space. [`Solid::unpack`] adds the
//! boxes: a full binary tree over the leaves, box 1 the root, boxes 2i and 2i + 1 inside
//! box i. They needn't be stored, since the leaves say it all.

use crate::read::{Error, Result, cast};
use bytemuck::{Pod, Zeroable, cast_slice, cast_slice_mut, pod_read_unaligned};

pub const VERSION: u32 = 1;
/// u32s in an unpacked page with its boxes.
pub const SLOT: usize = 4096;
/// Bytes of the tables of one zone at most, which is what the page keeps free for them.
pub const MAX_TABLES: usize = 512 * 1024;
pub const MAX_PAGES: usize = 8192;
/// Pages of shapes that the copies on one page may need.
pub const MAX_NEEDS: usize = 32;
/// Triangles in a leaf, and copies.
pub const LEAF: usize = 8;
pub const COPY_LEAF: usize = 2;
pub const MAX_LEAVES: usize = 128;

/// Kinds of page.
pub const LAND: u32 = 0;
pub const SHAPES: u32 = 1;
pub const COPIES: u32 = 2;

/// Solid from both sides, in a triangle's kind.
pub const DOUBLE: u8 = 0x80;
/// In a triangle's kind: it holds whoever is on foot, and nobody else. No flyer, camera, boat or thing that is thrown
/// notices it. For what stands unseen over a rail at a deadly drop. No file from before has it.
pub const ON_FOOT: u8 = 0x40;
/// Kinds of surface, by number.
pub const KINDS: [&str; 10] =
    ["other", "ground", "rock", "stone", "wood", "metal", "road", "grass", "sand", "water"];

macro_rules! records {
    ($($(#[$m:meta])* $name:ident = $size:literal { $($(#[$fm:meta])* $f:ident: $t:ty,)* })*) => {
        $(
            $(#[$m])*
            #[repr(C)]
            #[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
            pub struct $name { $($(#[$fm])* pub $f: $t,)* }
            const _: () = assert!(size_of::<$name>() == $size && align_of::<$name>() <= 4);
        )*
    };
}

records! {
    /// The start of the `SOLI` chunk.
    SolidHead = 32 {
        version: u32,
        pages: u32,
        shapes: u32,
        /// Page numbers in the list of needs.
        needs: u32,
        /// Metres: how far a solid surface may be from the drawn one.
        error: f32,
        reserved: [u32; 3],
    }

    SolidPage = 64 {
        /// What is on it lies in this box, in the zone's own metres. Not for `SHAPES`.
        min: [f32; 3],
        max: [f32; 3],
        /// From the start of the `SOLD` chunk.
        offset: u32,
        stored: u32,
        /// The first 8 bytes of blake3 of the stored bytes.
        hash: [u32; 2],
        kind: u32,
        /// For `COPIES`: the pages with their shapes, in the list of needs.
        first_need: u32,
        need_count: u32,
        reserved: [u32; 3],
    }

    /// One model, or a part of a large one.
    SolidShape = 40 {
        min: [f32; 3],
        max: [f32; 3],
        page: u32,
        first_leaf: u32,
        leaves: u32,
        /// Where its boxes start on the page.
        first_box: u32,
    }

    /// The start of an unpacked page.
    PageHead = 32 {
        kind: u32,
        points: u32,
        /// Triangles, a multiple of `LEAF`; or copies.
        count: u32,
        /// Boxes, once they are there.
        boxes: u32,
        /// A point, and a corner of a box, is `origin + step * u16`.
        origin: [f32; 3],
        step: f32,
    }

    /// Where a model stands.
    Copy = 52 {
        /// Three rows of four: x = m[0] * x + m[1] * y + m[2] * z + m[3], and so on.
        m: [f32; 12],
        shape: u32,
    }

    /// Least and most, in steps. Least above most for an empty one.
    Box16 = 12 { min: [u16; 3], max: [u16; 3], }
}

impl Box16 {
    const EMPTY: Self = Self { min: [u16::MAX; 3], max: [0; 3] };
    pub fn is_empty(&self) -> bool {
        self.min[0] > self.max[0]
    }
    fn join(a: Self, b: Self) -> Self {
        Self {
            min: [0, 1, 2].map(|i| a.min[i].min(b.min[i])),
            max: [0, 1, 2].map(|i| a.max[i].max(b.max[i])),
        }
    }
}

/// Boxes that a tree over so many leaves takes, with the unused one at 0.
pub fn boxes(leaves: usize) -> usize {
    2 * leaves.next_power_of_two()
}

/// Where the parts of a page start, in bytes.
struct Parts {
    points: usize,
    tris: usize,
    kinds: usize,
    copies: usize,
    end: usize,
}

fn parts(h: &PageHead) -> Parts {
    let points = size_of::<PageHead>();
    let (n, t) = (h.points as usize, h.count as usize);
    if h.kind == COPIES {
        let end = points + t * size_of::<Copy>();
        return Parts { points, tris: points, kinds: points, copies: points, end };
    }
    let tris = points + n * 6;
    let kinds = tris + t * 6;
    Parts { points, tris, kinds, copies: kinds, end: (kinds + t).next_multiple_of(4) }
}

/// An unpacked page, as the finder of hits reads it.
#[derive(Clone, Copy, Debug)]
pub struct SolidView<'a> {
    pub head: PageHead,
    pub points: &'a [[u16; 3]],
    pub tris: &'a [[u16; 3]],
    pub kinds: &'a [u8],
    pub copies: &'a [Copy],
    pub boxes: &'a [Box16],
}

impl<'a> SolidView<'a> {
    /// `page` is what `Solid::unpack` made.
    pub fn new(page: &'a [u32]) -> Self {
        let bytes: &[u8] = cast_slice(page);
        let head: PageHead = pod_read_unaligned(&bytes[..size_of::<PageHead>()]);
        let p = parts(&head);
        let copies = head.kind == COPIES;
        let boxes = p.end..p.end + head.boxes as usize * size_of::<Box16>();
        Self {
            head,
            points: if copies { &[] } else { cast_slice(&bytes[p.points..p.tris]) },
            tris: if copies { &[] } else { cast_slice(&bytes[p.tris..p.kinds]) },
            kinds: if copies { &[] } else { &bytes[p.kinds..p.kinds + head.count as usize] },
            copies: if copies { cast_slice(&bytes[p.copies..p.end]) } else { &[] },
            boxes: cast_slice(&bytes[boxes]),
        }
    }
    pub fn at(&self, p: [u16; 3]) -> [f32; 3] {
        [0, 1, 2].map(|i| self.head.origin[i] + self.head.step * p[i] as f32)
    }
}

/// The tables of a zone, checked.
#[derive(Clone, Copy, Debug)]
pub struct Solid<'a> {
    pub head: SolidHead,
    pub pages: &'a [SolidPage],
    pub shapes: &'a [SolidShape],
    pub needs: &'a [u32],
}

fn take<'a, T: Pod>(rest: &mut &'a [u8], count: u32) -> Result<&'a [T]> {
    let len = (count as usize).checked_mul(size_of::<T>()).ok_or(Error::Bad("solid tables"))?;
    let (list, after) = rest.split_at_checked(len).ok_or(Error::Short("solid tables"))?;
    *rest = after;
    cast(list)
}

fn good_box(min: &[f32; 3], max: &[f32; 3]) -> bool {
    (0..3).all(|i| min[i] <= max[i] && min[i].abs() < 1e6 && max[i].abs() < 1e6)
}

impl<'a> Solid<'a> {
    /// `bytes` is the `SOLI` chunk, which may have been checked before: `data` is the length
    /// of `SOLD`.
    pub fn parse(bytes: &'a [u8], data: u64) -> Result<Self> {
        let s = Self::trusted(bytes)?;
        for p in s.pages {
            let needs = p.first_need as u64 + p.need_count as u64;
            if !good_box(&p.min, &p.max)
                || p.offset as u64 + p.stored as u64 > data
                || p.kind > COPIES
                || p.need_count as usize > MAX_NEEDS
                || needs > s.needs.len() as u64
            {
                return Err(Error::Bad("a solid page"));
            }
        }
        for x in s.shapes {
            let shapes = s.pages.get(x.page as usize).is_some_and(|p| p.kind == SHAPES);
            if !good_box(&x.min, &x.max)
                || !shapes
                || x.leaves == 0
                || x.leaves as usize > MAX_LEAVES
                || x.first_leaf as usize > SLOT
                || x.first_box as usize > SLOT
            {
                return Err(Error::Bad("a solid shape"));
            }
        }
        if s.needs.iter().any(|&n| s.pages.get(n as usize).is_none_or(|p| p.kind != SHAPES)) {
            return Err(Error::Bad("a solid page's needs"));
        }
        Ok(s)
    }

    /// The tables of a chunk that `parse` has been through before.
    pub fn trusted(bytes: &'a [u8]) -> Result<Self> {
        let mut rest = bytes;
        let head = take::<SolidHead>(&mut rest, 1)?[0];
        if head.version != VERSION {
            return Err(Error::Bad("version of the solid shapes"));
        }
        if head.pages as usize > MAX_PAGES || !(0.0..100.0).contains(&head.error) {
            return Err(Error::Bad("solid tables"));
        }
        let pages = take(&mut rest, head.pages)?;
        let shapes = take(&mut rest, head.shapes)?;
        let needs = take(&mut rest, head.needs)?;
        Ok(Self { head, pages, shapes, needs })
    }

    pub fn needs(&self, p: &SolidPage) -> &'a [u32] {
        let first = p.first_need as usize;
        self.needs.get(first..first + p.need_count as usize).unwrap_or(&[])
    }

    /// Unpacks and checks a page and adds its boxes. Only the unpacking allocates.
    pub fn unpack(&self, page: usize, stored: &[u8], out: &mut [u32; SLOT]) -> Result<()> {
        let p = self.pages.get(page).ok_or(Error::Bad("a solid page's number"))?;
        if stored.len() != p.stored as usize || hash8(stored) != p.hash {
            return Err(Error::Hash("a solid page"));
        }
        if stored.first() == Some(&crate::coder::solid::MARK) {
            out.fill(0);
            let len = crate::coder::solid::read(crate::coder::Tables::ours(), stored, cast_slice_mut(&mut out[..]))?;
            return self.finish(page, len, out);
        }
        let mut packed = vec![0; 4 * SLOT];
        let got = ruzstd::decoding::FrameDecoder::new()
            .decode_all(stored, &mut packed)
            .map_err(|_| Error::Decode("a solid page"))?;
        out.fill(0);
        unfilter(&packed[..got], cast_slice_mut(&mut out[..]))?;
        self.finish(page, got, out)
    }

    /// Checks the `len` bytes of page number `page` and adds the boxes.
    pub fn finish(&self, page: usize, len: usize, out: &mut [u32; SLOT]) -> Result<()> {
        const BAD: Error = Error::Bad("inside a solid page");
        let kind = self.pages.get(page).ok_or(BAD)?.kind;
        let h: PageHead = pod_read_unaligned(cast_slice(&out[..8]));
        let most = 4 * SLOT as u32;
        let origin = h.origin.iter().all(|v| v.abs() < 1e6);
        if h.kind != kind || h.points > most || h.count > most || h.count == 0 || !origin {
            return Err(BAD);
        }
        if !(h.step > 0.0 && h.step < 100.0) || parts(&h).end != len {
            return Err(BAD);
        }
        let mut trees = [(0u32, 0u32, 0u32); MAX_LEAVES];
        let mut n = 0;
        let leaf = if kind == COPIES { COPY_LEAF } else { LEAF };
        let leaves = h.count.div_ceil(leaf as u32);
        if kind == SHAPES {
            let mut at = (0, 0);
            for s in self.shapes.iter().filter(|s| s.page as usize == page) {
                if (s.first_leaf, s.first_box) != at || n == trees.len() {
                    return Err(BAD);
                }
                trees[n] = (s.first_leaf, s.leaves, s.first_box);
                n += 1;
                at = (at.0 + s.leaves, at.1 + boxes(s.leaves as usize) as u32);
            }
            if at.0 != leaves {
                return Err(BAD);
            }
        } else {
            if leaves as usize > MAX_LEAVES {
                return Err(BAD);
            }
            trees[0] = (0, leaves, 0);
            n = 1;
        }
        let total: usize = trees[..n].iter().map(|t| boxes(t.1 as usize)).sum();
        if len + total * size_of::<Box16>() > 4 * SLOT {
            return Err(BAD);
        }
        out[3] = total as u32;
        let (body, room) = out.split_at_mut(len / 4);
        let room: &mut [Box16] = cast_slice_mut(&mut room[..total * 3]);
        let v = SolidView::new_body(body, &h);
        if v.tris.iter().flatten().any(|&i| i as u32 >= h.points)
            || (kind != COPIES && !(h.count as usize).is_multiple_of(LEAF))
        {
            return Err(BAD);
        }
        for c in v.copies {
            if c.shape as usize >= self.shapes.len() || !c.m.iter().all(|v| v.abs() < 1e6) {
                return Err(BAD);
            }
        }
        for &(first_leaf, leaves, first_box) in &trees[..n] {
            let wide = (leaves as usize).next_power_of_two();
            let tree = &mut room[first_box as usize..first_box as usize + 2 * wide];
            tree[0] = Box16::EMPTY;
            for (i, b) in tree[wide..].iter_mut().enumerate() {
                *b = Box16::EMPTY;
                if i >= leaves as usize {
                    continue;
                }
                let first = (first_leaf as usize + i) * leaf;
                for k in first..(first + leaf).min(h.count as usize) {
                    if kind == COPIES {
                        let (min, max) = self.copy_box(&v.copies[k]);
                        let q = |x: f32, i: usize| (x - h.origin[i]) / h.step;
                        *b = Box16::join(*b, Box16 {
                            // The step more on either side makes up for the rounding.
                            min: [0, 1, 2].map(|i| (q(min[i], i).floor() - 1.0) as u16),
                            max: [0, 1, 2].map(|i| (q(max[i], i).ceil() + 1.0) as u16),
                        });
                    } else if v.tris[k][0] != v.tris[k][1] {
                        for p in v.tris[k].map(|p| v.points[p as usize]) {
                            *b = Box16::join(*b, Box16 { min: p, max: p });
                        }
                    }
                }
            }
            for i in (1..wide).rev() {
                tree[i] = Box16::join(tree[2 * i], tree[2 * i + 1]);
            }
        }
        Ok(())
    }

    /// A box round a copy, in the zone's metres.
    pub fn copy_box(&self, c: &Copy) -> ([f32; 3], [f32; 3]) {
        let s = &self.shapes[c.shape as usize];
        shape_box(s, &c.m)
    }
}

/// A box round a shape that stands somewhere.
pub fn shape_box(s: &SolidShape, m: &[f32; 12]) -> ([f32; 3], [f32; 3]) {
    let mid = [0, 1, 2].map(|i| (s.min[i] + s.max[i]) * 0.5);
    let half = [0, 1, 2].map(|i| (s.max[i] - s.min[i]) * 0.5);
    let (mut min, mut max) = ([0.0; 3], [0.0; 3]);
    for r in 0..3 {
        let row = &m[4 * r..4 * r + 4];
        let c = row[0] * mid[0] + row[1] * mid[1] + row[2] * mid[2] + row[3];
        let e = row[0].abs() * half[0] + row[1].abs() * half[1] + row[2].abs() * half[2];
        (min[r], max[r]) = (c - e, c + e);
    }
    (min, max)
}

impl<'a> SolidView<'a> {
    /// Before there are boxes.
    fn new_body(body: &'a [u32], h: &PageHead) -> Self {
        let bytes: &[u8] = cast_slice(body);
        let p = parts(h);
        let copies = h.kind == COPIES;
        Self {
            head: *h,
            points: if copies { &[] } else { cast_slice(&bytes[p.points..p.tris]) },
            tris: if copies { &[] } else { cast_slice(&bytes[p.tris..p.kinds]) },
            kinds: if copies { &[] } else { &bytes[p.kinds..p.kinds + h.count as usize] },
            copies: if copies { cast_slice(&bytes[p.copies..p.end]) } else { &[] },
            boxes: &[],
        }
    }
}

/// The parts of a page's body whose numbers are kept as planes of bytes: where each starts,
/// how many records, and bytes a record.
fn planes(h: &PageHead) -> Result<[(usize, usize, usize); 2]> {
    if h.points as usize > 4 * SLOT || h.count as usize > 4 * SLOT {
        return Err(Error::Bad("inside a solid page"));
    }
    let p = parts(h);
    let (n, t) = (h.points as usize, h.count as usize);
    Ok(if h.kind == COPIES {
        [(p.copies, t, size_of::<Copy>()), (p.end, 0, 1)]
    } else {
        [(p.points, n, 6), (p.tris, t, 6)]
    })
}

/// For the cook: a page as zstd likes it best. Points become the difference from the one
/// before, corners of triangles how far they are below the next new point, and then each
/// part goes byte by byte: first the first byte of every record, then the second.
pub fn filter(raw: &[u8]) -> Result<Vec<u8>> {
    let h: PageHead = pod_read_unaligned(raw.get(..32).ok_or(Error::Short("a solid page"))?);
    let mut out = raw.to_vec();
    if h.kind != COPIES {
        let p = parts(&h);
        let u = |at: usize| u16::from_le_bytes([raw[at], raw[at + 1]]);
        for at in (p.points + 6..p.tris).step_by(2) {
            out[at..at + 2].copy_from_slice(&u(at).wrapping_sub(u(at - 6)).to_le_bytes());
        }
        let mut next = 0u16;
        for at in (p.tris..p.kinds).step_by(2) {
            let v = u(at);
            out[at..at + 2].copy_from_slice(&next.wrapping_sub(v).to_le_bytes());
            next = next.max(v.saturating_add(1));
        }
    }
    let flat = out.clone();
    for (at, n, wide) in planes(&h)? {
        for i in 0..n {
            for k in 0..wide {
                out[at + k * n + i] = flat[at + i * wide + k];
            }
        }
    }
    Ok(out)
}

fn unfilter(packed: &[u8], out: &mut [u8]) -> Result<()> {
    let h: PageHead = pod_read_unaligned(packed.get(..32).ok_or(Error::Short("a solid page"))?);
    let list = planes(&h)?;
    if parts(&h).end != packed.len() || packed.len() > out.len() {
        return Err(Error::Bad("inside a solid page"));
    }
    out[..packed.len()].copy_from_slice(packed);
    for (at, n, wide) in list {
        for i in 0..n {
            for k in 0..wide {
                out[at + i * wide + k] = packed[at + k * n + i];
            }
        }
    }
    if h.kind != COPIES {
        let p = parts(&h);
        for at in (p.points + 6..p.tris).step_by(2) {
            let d = u16::from_le_bytes([out[at], out[at + 1]]);
            let v = d.wrapping_add(u16::from_le_bytes([out[at - 6], out[at - 5]]));
            out[at..at + 2].copy_from_slice(&v.to_le_bytes());
        }
        let mut next = 0u16;
        for at in (p.tris..p.kinds).step_by(2) {
            let v = next.wrapping_sub(u16::from_le_bytes([out[at], out[at + 1]]));
            out[at..at + 2].copy_from_slice(&v.to_le_bytes());
            next = next.max(v.saturating_add(1));
        }
    }
    Ok(())
}

pub fn hash8(bytes: &[u8]) -> [u32; 2] {
    let h = crate::hash16(bytes);
    [0, 4].map(|i| u32::from_le_bytes([h[i], h[i + 1], h[i + 2], h[i + 3]]))
}

/// For the cook: a page of triangles as it is before packing. `kinds` has one for each.
pub fn write_triangles(
    kind: u32,
    origin: [f32; 3],
    step: f32,
    points: &[[u16; 3]],
    tris: &[[u16; 3]],
    kinds: &[u8],
) -> Vec<u8> {
    let (points_n, count) = (points.len() as u32, tris.len() as u32);
    let h = PageHead { kind, points: points_n, count, boxes: 0, origin, step };
    let mut out = bytemuck::bytes_of(&h).to_vec();
    out.extend_from_slice(cast_slice(points));
    out.extend_from_slice(cast_slice(tris));
    out.extend_from_slice(kinds);
    out.resize(out.len().next_multiple_of(4), 0);
    out
}

/// For the cook: a page of copies.
pub fn write_copies(origin: [f32; 3], step: f32, copies: &[Copy]) -> Vec<u8> {
    let count = copies.len() as u32;
    let h = PageHead { kind: COPIES, points: 0, count, boxes: 0, origin, step };
    let mut out = bytemuck::bytes_of(&h).to_vec();
    out.extend_from_slice(cast_slice(copies));
    out
}

/// For the cook: the `SOLI` chunk.
pub fn write_tables(error: f32, pages: &[SolidPage], shapes: &[SolidShape], needs: &[u32]) -> Vec<u8> {
    let head = SolidHead {
        version: VERSION,
        pages: pages.len() as u32,
        shapes: shapes.len() as u32,
        needs: needs.len() as u32,
        error,
        reserved: [0; 3],
    };
    let mut out = bytemuck::bytes_of(&head).to_vec();
    out.extend_from_slice(cast_slice(pages));
    out.extend_from_slice(cast_slice(shapes));
    out.extend_from_slice(cast_slice(needs));
    out
}
