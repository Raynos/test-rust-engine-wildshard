//! Copies that somebody has pushed: they are drawn where they are now by writing their new place into the page of
//! copies on the card, which the cut reads anew in each frame. The page comes from the file with the old place, so it
//! is written again whenever the page comes to the card again.
//!
//! All cells with the same kind of zone share the page, so a pushed crate is pushed in all of them.

use bytemuck::{cast, cast_slice};
use format::{Instance, PAGE_SIZE, PageHeader, page_kind};
use glam::{Quat, Vec3};
use touch::Loose;

use crate::front::Start;
use crate::zone::Body;

const NONE: u32 = u32::MAX;
/// Bytes of a record that say where it is: place, turn and rank.
const PLACE: usize = 20;
/// Bytes of a page up to the size of the ball round all of its copies.
#[cfg_attr(not(target_arch = "wasm32"), allow(dead_code))]
pub const WIDE_AT: u32 = std::mem::offset_of!(PageHeader, reserved) as u32 + 12;
/// That size once one of them may be anywhere. Each copy is still looked at alone.
#[cfg_attr(not(target_arch = "wasm32"), allow(dead_code))]
pub const WIDE: f32 = 2_000.0;

/// The first bytes of a record.
fn record(at: Vec3, turn: Quat, rank: u32) -> [u32; PLACE / 4] {
    let turn = if turn.w < 0.0 { -turn } else { turn };
    let [x, y, z, _] = turn.to_array().map(|v| (v * 32_767.0).round() as i16 as u16);
    let mut words = [0; PLACE / 4];
    words[..3].copy_from_slice(&at.to_array().map(f32::to_bits));
    words[3..].copy_from_slice(&cast::<[u16; 4], [u32; 2]>([x, y, z, rank as u16]));
    words
}

struct One {
    /// Its kind of zone and its page in that file, and where in the page it is.
    page: [u32; 2],
    byte: u32,
    words: [u32; PLACE / 4],
    slot: u32,
    due: bool,
}

#[derive(Default)]
pub struct Pushed {
    /// By place on the card: the kind of zone and the page, for a page of copies.
    pages: Vec<[u32; 2]>,
    all: Vec<One>,
}

impl Pushed {
    pub fn new(slots: usize) -> Self {
        Self { pages: vec![[NONE; 2]; slots], all: Vec::new() }
    }
    /// Nothing is on the card any more.
    pub fn forget(&mut self) {
        self.pages.fill([NONE; 2]);
    }
    /// A page has come to the card: one of copies with its kind of zone and number, or any other.
    pub fn came(&mut self, slot: u32, page: Option<[u32; 2]>) {
        self.pages[slot as usize] = page.unwrap_or([NONE; 2]);
        for o in self.all.iter_mut().filter(|o| Some(o.page) == page) {
            (o.slot, o.due) = (slot, true);
        }
    }
    /// `drawn` as `Loose::drawn` gives it.
    pub fn put(&mut self, kind: u32, drawn: &[[u32; 3]], at: Vec3, turn: Quat) {
        for &[page, byte, rank] in drawn {
            let (page, words) = ([kind, page], record(at, turn, rank));
            let is_it = |o: &&mut One| o.page == page && o.byte == byte;
            if let Some(o) = self.all.iter_mut().find(is_it) {
                (o.words, o.due) = (words, true);
                continue;
            }
            let slot = self.pages.iter().position(|p| *p == page);
            let slot = slot.map_or(NONE, |s| s as u32);
            self.all.push(One { page, byte, words, slot, due: true });
        }
    }
    /// Those whose page is on the card and hasn't been told yet: its place there, the byte in it, and what to write.
    pub fn due(&mut self) -> impl Iterator<Item = (u32, u32, &[u32; PLACE / 4])> {
        let pages = &self.pages;
        self.all.iter_mut().filter_map(|o| {
            let is_there = pages.get(o.slot as usize) == Some(&o.page);
            (std::mem::take(&mut o.due) && is_there).then_some((o.slot, o.byte, &o.words))
        })
    }
}

/// The text of `name.loose` with the page, byte and rank of every placement that draws each thing.
pub fn look_up(text: &str, start: &mut Start, body: &dyn Body) -> Result<String, String> {
    let loose = Loose::read(text)?;
    let mut drawn = vec![String::new(); loose.len()];
    let mut today = start.today.take();
    let shard = start.shard()?;
    let mut decoder = format::codec::Decoder::new();
    let (mut room, mut stored) = (Vec::<u32>::new(), Vec::new());
    for s in shard.tables.segments.iter() {
        let pages = s.first_page..s.first_page + s.page_count as u32;
        let of = |p: u32| shard.tables.pages.get(p).map_or(0, |e| e.kind);
        if !pages.clone().any(|p| of(p) == page_kind::INSTANCES) {
            continue;
        }
        room.clear();
        room.resize(s.page_count as usize * PAGE_SIZE / 4, 0);
        if let Some(today) = &mut today {
            let rooms = room.as_chunks_mut::<{ PAGE_SIZE / 4 }>().0;
            for (p, to) in pages.clone().zip(rooms).filter(|(p, _)| of(*p) == page_kind::INSTANCES) {
                let made = today.page(p, &mut |at, out| body.read(at, out), to);
                made.map_err(|e| format!("page {p}: {e}"))?;
            }
        } else {
            stored.resize(s.stored as usize, 0);
            body.read(s.offset.get(), &mut stored)?;
            let to = bytemuck::cast_slice_mut(&mut room);
            decoder.decode(s, &stored, to).map_err(|e| e.to_string())?;
        }
        let rooms = room.as_chunks::<{ PAGE_SIZE / 4 }>().0;
        for (p, page) in pages.zip(rooms).filter(|(p, _)| of(*p) == page_kind::INSTANCES) {
            let bytes: &[u8] = cast_slice(page);
            let head = format::Page::header(bytes).map_err(|e| e.to_string())?;
            let (_, copies) = format::Page::parse_instances(bytes).map_err(|e| e.to_string())?;
            for (i, c) in copies.iter().enumerate() {
                for (n, out) in drawn.iter_mut().enumerate() {
                    if head.mover < 0 && is_at(&loose, n, c) {
                        let byte = head.point_offset as usize + i * size_of::<Instance>();
                        *out += &format!(" {p} {byte} {}", c.rank);
                    }
                }
            }
        }
    }
    start.today = today;
    if let Some(n) = drawn.iter().position(String::is_empty) {
        let at = loose.place(n);
        return Err(format!("nothing is drawn at {at:.2}: the list is of another file"));
    }
    let mut next = drawn.iter();
    let line = |l: &str| match l.starts_with("at ") {
        true => format!("{l}{}\n", next.next().map_or("", String::as_str)),
        false => format!("{l}\n"),
    };
    Ok(text.lines().map(line).collect())
}

fn is_at(loose: &Loose, thing: usize, c: &Instance) -> bool {
    let place = loose.place(thing);
    if place.distance_squared(Vec3::from(c.pos)) > 1e-5 {
        return false;
    }
    let [x, y, z] = c.rot.map(|v| v as f32 / 32_767.0);
    let w = (1.0 - x * x - y * y - z * z).max(0.0).sqrt();
    loose.turn(thing).0.dot(Quat::from_xyzw(x, y, z, w)).abs() > 0.9999
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_pushed_copy_is_written_again_when_its_page_comes_back() {
        let mut p = Pushed::new(8);
        p.came(5, Some([2, 77]));
        p.put(2, &[[77, 640, 9]], Vec3::new(1.0, 2.0, 3.0), Quat::from_xyzw(0.0, 0.6, 0.0, -0.8));
        let got: Vec<_> = p.due().map(|(s, b, w)| (s, b, *w)).collect();
        let [a, b, c, d, e] = got[0].2;
        assert_eq!((got.len(), got[0].0, got[0].1), (1, 5, 640));
        assert_eq!([a, b, c].map(f32::from_bits), [1.0, 2.0, 3.0]);
        // The turn's w is never below 0, and the rank stays.
        assert_eq!(cast::<[u32; 2], [i16; 4]>([d, e]), [0, -19_660, 0, 9]);
        assert_eq!(p.due().count(), 0);
        // Another page takes its place on the card, and it comes to another one.
        p.came(5, None);
        p.put(2, &[[77, 640, 9]], Vec3::ZERO, Quat::IDENTITY);
        assert_eq!(p.due().count(), 0);
        p.came(3, Some([1, 77]));
        assert_eq!(p.due().count(), 0);
        p.came(1, Some([2, 77]));
        assert_eq!(p.due().map(|d| d.0).collect::<Vec<_>>(), [1]);
    }
}
