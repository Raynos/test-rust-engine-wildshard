//! Segment packing. A geometry page is first rearranged into streams that compress well:
//! differences between neighbouring points, one byte plane at a time. Then the whole
//! segment goes through zstd. Unpacking writes only into buffers of known size.
//!
//! The cook compresses with the C zstd library; this crate only unpacks, in pure Rust,
//! so that it builds for the browser.

use crate::point::{COORD_MAX, Point};
use crate::read::{Error, Page, Result, cast};
use crate::types::*;
use crate::{PAGE_SIZE, SEGMENT_PAGES, hash16};

/// Filtered bytes of one point.
const POINT_BYTES: usize = 23;
/// Upper bound of a filtered page: a flag byte, then either a raw page or the streams.
pub const MAX_FILTERED_PAGE: usize = 1 + PAGE_SIZE + PAGE_SIZE / 20 * 4;
/// Scratch bytes a [`Decoder`] keeps.
pub const SCRATCH: usize = MAX_FILTERED_PAGE * SEGMENT_PAGES;

fn zigzag(d: i32) -> u32 {
    ((d << 1) ^ (d >> 31)) as u32
}
fn unzigzag(v: u32) -> i32 {
    ((v >> 1) as i32) ^ -((v & 1) as i32)
}
/// Difference of two 18-bit numbers, folded so that it fits 18 bits.
fn fold18(now: u32, before: u32) -> u32 {
    let d = (now.wrapping_sub(before) & COORD_MAX) as i32;
    let d = if d > (COORD_MAX >> 1) as i32 { d - COORD_MAX as i32 - 1 } else { d };
    zigzag(d) & COORD_MAX
}
fn unfold18(v: u32, before: u32) -> u32 {
    before.wrapping_add(unzigzag(v) as u32) & COORD_MAX
}
fn fold10(now: u32, before: u32) -> u32 {
    let d = (now.wrapping_sub(before) & 1023) as i32;
    zigzag(if d > 511 { d - 1024 } else { d }) & 1023
}
fn unfold10(v: u32, before: u32) -> u32 {
    before.wrapping_add(unzigzag(v) as u32) & 1023
}

/// Appends the filtered form of `page`. Allocates.
pub fn filter_page(page: &[u8], out: &mut Vec<u8>) {
    let start = out.len();
    out.push(1);
    if try_filter(page, out).is_none() {
        out.truncate(start);
        out.push(0);
        out.extend_from_slice(page);
    }
}

fn layout(h: &PageHeader) -> Option<(usize, usize, usize)> {
    // Only the layout the writer makes: header, clusters, points, triangles, zeros.
    let points = size_of::<PageHeader>() + h.cluster_count as usize * size_of::<Cluster>();
    let tris = points + h.point_count as usize * size_of::<Point>();
    let end = tris + h.triangle_count as usize * 4;
    (h.kind == page_kind::GEOMETRY
        && h.cluster_offset as usize == size_of::<PageHeader>()
        && h.point_offset as usize == points
        && h.triangle_offset as usize == tris
        && end <= PAGE_SIZE)
        .then_some((points, tris, end))
}

fn try_filter(page: &[u8], out: &mut Vec<u8>) -> Option<()> {
    let p = Page::parse(page).ok()?;
    let (at_points, _, end) = layout(p.header)?;
    if page[end..].iter().any(|&b| b != 0) || p.triangles.iter().any(|t| t[3] != 0) {
        return None;
    }
    out.extend_from_slice(&page[..at_points]);
    let n = p.points.len();
    let at = out.len();
    out.resize(at + n * POINT_BYTES, 0);
    let planes = &mut out[at..];
    let mut before = Point::default();
    let mut before_shift = 0u32;
    for (i, q) in p.points.iter().enumerate() {
        let (a, b) = (q.pos(), before.pos());
        let mut put = |plane: usize, v: u32| planes[plane * n + i] = v as u8;
        for k in 0..3 {
            let d = fold18(a[k], b[k]);
            put(k * 3, d);
            put(k * 3 + 1, d >> 8);
            put(k * 3 + 2, d >> 16);
        }
        // How far ahead the target is, compared with the point before.
        let shift = q.target().wrapping_sub(i as u32) & 1023;
        let d = fold10(shift, before_shift);
        put(9, d);
        put(10, d >> 8);
        before_shift = shift;
        for w in 0..2 {
            let (a, b) = (q.0[2 + w].to_le_bytes(), before.0[2 + w].to_le_bytes());
            for k in 0..4 {
                put(11 + w * 4 + k, a[k].wrapping_sub(b[k]) as u32);
            }
        }
        let (a, b) = (q.uv(), before.uv());
        for k in 0..2 {
            let d = zigzag(a[k].wrapping_sub(b[k]) as i16 as i32);
            put(19 + k * 2, d);
            put(20 + k * 2, d >> 8);
        }
        before = *q;
    }
    let n = p.triangles.len();
    let at = out.len();
    out.resize(at + n * 3, 0);
    let planes = &mut out[at..];
    let mut before = [0u8; 4];
    for (i, t) in p.triangles.iter().enumerate() {
        for k in 0..3 {
            planes[k * n + i] = t[k].wrapping_sub(before[k]);
        }
        before = *t;
    }
    Some(())
}

/// Undoes [`filter_page`]. Returns how much of `src` it used.
fn unfilter_page(src: &[u8], page: &mut [u8]) -> Result<usize> {
    const BAD: Error = Error::Decode("filtered page");
    let kind = *src.first().ok_or(BAD)?;
    let src = &src[1..];
    if kind == 0 {
        page.copy_from_slice(src.get(..PAGE_SIZE).ok_or(BAD)?);
        return Ok(1 + PAGE_SIZE);
    }
    if kind != 1 {
        return Err(BAD);
    }
    let head = size_of::<PageHeader>();
    // Copied first, so that it is read from the aligned page.
    page.get_mut(..head).ok_or(BAD)?.copy_from_slice(src.get(..head).ok_or(BAD)?);
    let h = cast::<PageHeader>(&page[..head])?[0];
    let (at_points, at_tris, end) = layout(&h).ok_or(BAD)?;
    page[..at_points].copy_from_slice(src.get(..at_points).ok_or(BAD)?);
    let (n, m) = (h.point_count as usize, h.triangle_count as usize);
    let used = at_points + n * POINT_BYTES + m * 3;
    let planes = src.get(at_points..used).ok_or(BAD)?;
    let (planes, tris) = planes.split_at(n * POINT_BYTES);
    let mut before = Point::default();
    let mut shift = 0u32;
    for (i, out) in page[at_points..at_tris].as_chunks_mut::<{ size_of::<Point>() }>().0.iter_mut().enumerate() {
        let get = |plane: usize| planes[plane * n + i] as u32;
        let b = before.pos();
        let mut q = Point::default();
        q.set_pos([0, 1, 2].map(|k| {
            let v = get(k * 3) | (get(k * 3 + 1) << 8) | (get(k * 3 + 2) << 16);
            unfold18(v & COORD_MAX, b[k])
        }));
        shift = unfold10(get(9) | (get(10) << 8), shift);
        q.set_target((shift + i as u32) & 1023);
        for w in 0..2 {
            let mut v = before.0[2 + w].to_le_bytes();
            for (k, v) in v.iter_mut().enumerate() {
                *v = v.wrapping_add(get(11 + w * 4 + k) as u8);
            }
            q.0[2 + w] = u32::from_le_bytes(v);
        }
        let b = before.uv();
        q.set_uv([0, 1].map(|k| {
            b[k].wrapping_add(unzigzag(get(19 + k * 2) | (get(20 + k * 2) << 8)) as u16)
        }));
        out.copy_from_slice(bytemuck::bytes_of(&q));
        before = q;
    }
    let mut before = [0u8; 4];
    for (i, out) in page[at_tris..end].as_chunks_mut::<4>().0.iter_mut().enumerate() {
        for k in 0..3 {
            before[k] = before[k].wrapping_add(tris[k * m + i]);
        }
        out.copy_from_slice(&before);
    }
    page[end..].fill(0);
    Ok(1 + used)
}

/// Unpacks segments. Make one for each worker and keep it: its buffers are reused.
pub struct Decoder {
    scratch: Vec<u8>,
    zstd: ruzstd::decoding::FrameDecoder,
}
impl Default for Decoder {
    fn default() -> Self {
        Self::new()
    }
}
impl Decoder {
    pub fn new() -> Self {
        Self { scratch: vec![0; SCRATCH], zstd: ruzstd::decoding::FrameDecoder::new() }
    }

    /// Checks `stored` against the segment's length and hash, then unpacks it into
    /// `out`, which must be exactly `segment.raw` bytes and 4-byte aligned.
    pub fn decode(&mut self, segment: &Segment, stored: &[u8], out: &mut [u8]) -> Result<()> {
        if stored.len() != segment.stored as usize {
            return Err(Error::Short("segment"));
        }
        if hash16(stored) != segment.hash {
            return Err(Error::Hash("segment"));
        }
        if out.len() != segment.raw as usize
            || out.len() != segment.page_count as usize * PAGE_SIZE
            || segment.page_count as usize > SEGMENT_PAGES
        {
            return Err(Error::Bad("segment size"));
        }
        match segment.codec {
            codec_id::RAW => {
                if stored.len() != out.len() {
                    return Err(Error::Bad("segment size"));
                }
                out.copy_from_slice(stored);
                Ok(())
            }
            codec_id::ZSTD => {
                let n = self
                    .zstd
                    .decode_all(stored, out)
                    .map_err(|_| Error::Decode("zstd"))?;
                if n == out.len() { Ok(()) } else { Err(Error::Decode("zstd length")) }
            }
            codec_id::FILTER_ZSTD => {
                let n = self
                    .zstd
                    .decode_all(stored, &mut self.scratch)
                    .map_err(|_| Error::Decode("zstd"))?;
                let mut at = 0;
                for page in out.as_chunks_mut::<PAGE_SIZE>().0 {
                    at += unfilter_page(&self.scratch[at..n], page)?;
                }
                if at == n { Ok(()) } else { Err(Error::Decode("bytes left over")) }
            }
            _ => Err(Error::Decode("unknown codec")),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn folds() {
        for (a, b) in [(0, COORD_MAX), (COORD_MAX, 0), (5, 9), (131_072, 0), (131_071, 0)] {
            assert_eq!(unfold18(fold18(a, b), b), a);
        }
        for a in 0..1024 {
            for b in [0, 1, 511, 512, 1023] {
                assert_eq!(unfold10(fold10(a, b), b), a);
            }
        }
    }
}
