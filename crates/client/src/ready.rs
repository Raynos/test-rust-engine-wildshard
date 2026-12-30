//! What a loader has made, as the drawing worker takes it.
//!
//! In a browser an answer is bytes in a message, and the drawing worker reads what stands before the pages
//! and hands the pages to the card. Threads of one program share their memory, so there the loader does
//! both: it reads the head, and lays the bytes where the card can read them. The drawing thread then never
//! touches them.

use std::mem::offset_of;

use format::PageHeader;
use gpu::rows::{PageUse, TILE_BYTES, page_kib};
use stream::meta::{ChildRef, MAX_PARENTS, MAX_TEX, Record, TexRef};

use crate::links::kid_from;
use crate::zone::{COARSER_AT, MOST_KIDS, PAGES_AT, TEXTURES_AT, WEARS_AT, Wears};

/// The word of a group's head after the three counts: 1 if it has a large, solid, one-sided cluster of a zone's own look whose light is finished,
/// as a train has.
pub const GLOWS_AT: usize = 3;
/// How large that is, as a radius in metres.
pub const LARGE_GLOW: f32 = 1.5;

/// What stands before the pages of an answer: the groups below them, their textures, the groups above them.
#[derive(Clone)]
pub struct Head {
    kids: [ChildRef; MOST_KIDS],
    tex: [TexRef; MAX_TEX],
    ups: [ChildRef; MAX_PARENTS],
    counts: [usize; 3],
    /// Its materials: `WEARS_AT`.
    wears: Wears,
    /// `GLOWS_AT`.
    glows: bool,
}

impl Head {
    pub const WORDS: usize = PAGES_AT / 4;

    pub fn read(head: &[u32; Self::WORDS]) -> Head {
        let mut kids = [ChildRef::default(); MOST_KIDS];
        let count = (head[0] as usize).min(MOST_KIDS);
        for (kid, words) in kids[..count].iter_mut().zip(head[4..].as_chunks::<8>().0) {
            *kid = kid_from(words);
        }
        let mut tex = [TexRef::default(); MAX_TEX];
        let blocks = (head[1] as usize).min(MAX_TEX);
        let words = head[TEXTURES_AT / 4..].as_chunks::<3>().0;
        for (t, &[block, reach, tiles]) in tex[..blocks].iter_mut().zip(words) {
            *t = TexRef {
                block,
                reach: f32::from_bits(reach),
                tiles,
            };
        }
        let mut ups = [ChildRef::default(); MAX_PARENTS];
        let coarser = (head[2] as usize).min(MAX_PARENTS);
        let words = head[COARSER_AT / 4..WEARS_AT / 4].as_chunks::<8>().0;
        for (up, words) in ups[..coarser].iter_mut().zip(words) {
            *up = kid_from(words);
        }
        Head {
            kids,
            tex,
            ups,
            counts: [count, blocks, coarser],
            wears: std::array::from_fn(|i| head[WEARS_AT / 4 + i]),
            glows: head[GLOWS_AT] == 1,
        }
    }

    /// Has it something large whose light is finished, in one of these materials?
    pub fn glows(&self, of: &Wears) -> bool {
        self.glows && self.wears_any(of)
    }

    /// Does something in it wear one of these materials? Whoever has too many to be told apart says no.
    pub fn wears_any(&self, of: &Wears) -> bool {
        self.wears != [u32::MAX; 8] && self.wears.iter().zip(of).any(|(a, b)| a & b != 0)
    }

    /// Leaves out the group's near pages if nothing in it wears one of these materials.
    pub fn near_only_for(mut self, own: &Wears) -> Head {
        if self.wears.iter().zip(own).all(|(a, b)| a & b == 0) {
            let mut n = 0;
            for i in 0..self.counts[1] {
                if !self.tex[i].is_near() {
                    self.tex[n] = self.tex[i];
                    n += 1;
                }
            }
            self.counts[1] = n;
        }
        self
    }

    pub fn record(&self) -> Record<'_> {
        Record {
            kids: &self.kids[..self.counts[0]],
            tex: &self.tex[..self.counts[1]],
        }
    }
    pub fn coarser(&self) -> &[ChildRef] {
        &self.ups[..self.counts[2]]
    }
}

/// What a page's own header says of its use.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Stamp {
    /// A `PageUse`.
    pub what: u32,
    /// For a model's page: which part it is.
    pub part: u32,
    /// For a page of copies: its number.
    pub number: u32,
    /// KiB of the page that hold something.
    pub kib: u8,
}

/// Where a page's header says what it is for: its use, and then for a model's page its part.
const USE_AT: usize = offset_of!(PageHeader, stamp);
const NUMBER_AT: usize = offset_of!(PageHeader, page);

impl Stamp {
    /// `read` fills four or eight bytes from that place in the page on.
    pub fn read(read: impl Fn(usize, &mut [u8])) -> Stamp {
        let mut stamp = [0; 8];
        read(USE_AT, &mut stamp);
        let [what, part] = bytemuck::cast::<_, [u32; 2]>(stamp);
        let mut number = [0; 4];
        if what == PageUse::Copies as u32 {
            read(NUMBER_AT, &mut number);
        }
        let mut head = [0; size_of::<PageHeader>()];
        read(0, &mut head);
        Stamp {
            what,
            part,
            number: u32::from_le_bytes(number),
            kib: page_kib(&bytemuck::pod_read_unaligned(&head)),
        }
    }
}

/// An answer with so many bytes has texture tiles in it, and no head.
pub fn is_tiles(bytes: usize) -> bool {
    bytes.is_multiple_of(TILE_BYTES as usize)
}

#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub use here::{Made, aside, facts_in, facts_out, packed, to_send};

/// In a browser.
#[cfg(target_arch = "wasm32")]
mod here {
    use gpu::rows::PAGE_BYTES;
    use js_sys::{Array, Uint8Array};
    use wasm_bindgen::prelude::*;

    use super::{Head, Stamp, is_tiles};
    use crate::packed::{Message, message_of, to_message};
    use crate::steps;
    use crate::zone::{Facts, PAGES_AT};

    /// Pages, tiles or a map of a field.
    #[derive(Clone)]
    pub struct Made(Uint8Array);

    impl Made {
        pub fn from(v: JsValue) -> Option<Made> {
            v.dyn_into().ok().map(Made)
        }
        pub fn bytes(&self) -> &Uint8Array {
            &self.0
        }
        /// Tells `take` what stands before the pages. Nothing does before tiles.
        pub fn head<R>(&self, take: impl FnOnce(Option<Head>) -> R) -> R {
            if is_tiles(self.0.byte_length() as usize) {
                return take(None);
            }
            let mut head = [0u32; Head::WORDS];
            self.0
                .subarray(0, PAGES_AT as u32)
                .copy_to(bytemuck::cast_slice_mut(&mut head));
            take(Some(Head::read(&head)))
        }
        /// How many pages stand behind the head.
        pub fn pages(&self) -> u32 {
            self.0.length().saturating_sub(PAGES_AT as u32) / PAGE_BYTES
        }
        pub fn stamp(&self, page: u32) -> Stamp {
            let from = PAGES_AT as u32 + page * PAGE_BYTES;
            Stamp::read(|at, out| {
                let at = from + at as u32;
                self.0.subarray(at, at + out.len() as u32).copy_to(out);
            })
        }
        /// Gives the memory back at once.
        pub fn let_go(&self) {
            steps::let_go(&self.0);
        }
    }

    /// The bytes for a message, and what is given away with it.
    pub fn to_send(bytes: &[u8]) -> (JsValue, Array) {
        given(Uint8Array::from(bytes))
    }
    /// The same for `size` bytes that `pack` hands over.
    pub fn packed(size: u32, pack: impl FnOnce(&mut dyn FnMut(&[u8]))) -> (JsValue, Array) {
        given(message_of(size, pack))
    }
    fn given(bytes: Uint8Array) -> (JsValue, Array) {
        let only = Array::of1(&bytes.buffer());
        (bytes.into(), only)
    }

    /// What the drawing worker has to know of a zone, for a message, and what is given away with it.
    pub fn facts_out(facts: Facts) -> (JsValue, JsValue) {
        let facts = to_message(|out| facts.pack(out));
        let given = facts.buffer().into();
        (facts.into(), given)
    }
    pub fn facts_in(v: JsValue) -> Option<Facts> {
        Facts::from_packed(&mut Message::new(v.dyn_into().ok()?))
    }

    /// Work that would hold up a picture. A worker has nobody else to do it.
    pub async fn aside<T>(work: impl FnOnce() -> T) -> T {
        work()
    }
}

/// In a program of its own.
#[cfg(all(feature = "native", not(target_arch = "wasm32")))]
mod here {
    use gpu::bodies::Read;
    use gpu::rows::PAGE_BYTES;
    use js_sys::Array;
    use stand::hand::Load;
    use wasm_bindgen::prelude::*;

    use super::{Head, Stamp, is_tiles};
    use crate::zone::{Facts, PAGES_AT};

    /// Pages, tiles or a map of a field.
    pub struct Made {
        bytes: Load,
        head: Option<Box<Head>>,
        /// By page.
        stamps: Vec<Stamp>,
    }

    impl Made {
        fn of(bytes: &[u8]) -> Made {
            let (mut head, mut stamps) = (None, Vec::new());
            // An answer that is too short for its head has none, and is taken for a damaged one.
            if let Some((first, pages)) = bytes.split_at_checked(PAGES_AT)
                && !is_tiles(bytes.len())
            {
                let mut words = [0u32; Head::WORDS];
                bytemuck::cast_slice_mut(&mut words).copy_from_slice(first);
                head = Some(Box::new(Head::read(&words)));
                let page =
                    |p: &[u8]| Stamp::read(|at, out| out.copy_from_slice(&p[at..at + out.len()]));
                let pages = pages.as_chunks::<{ PAGE_BYTES as usize }>().0;
                stamps = pages.iter().map(|p| page(p)).collect();
            }
            Made {
                bytes: Load::new(bytes),
                head,
                stamps,
            }
        }
        pub fn from(v: JsValue) -> Option<Made> {
            stand::take(&v)
        }
        pub fn bytes(&self) -> &Load {
            &self.bytes
        }
        /// Tells `take` what stands before the pages. Nothing does before tiles.
        pub fn head<R>(&self, take: impl FnOnce(Option<Head>) -> R) -> R {
            take(self.head.as_deref().cloned())
        }
        pub fn pages(&self) -> u32 {
            self.stamps.len() as u32
        }
        pub fn stamp(&self, page: u32) -> Stamp {
            self.stamps.get(page as usize).copied().unwrap_or_default()
        }
        /// It goes when nobody has it any more.
        pub fn let_go(&self) {}
    }

    /// The bytes for a message, and what is given away with it.
    pub fn to_send(bytes: &[u8]) -> (JsValue, Array) {
        (stand::give(Made::of(bytes)), Array::new())
    }
    /// The same for `size` bytes that `pack` hands over.
    pub fn packed(size: u32, pack: impl FnOnce(&mut dyn FnMut(&[u8]))) -> (JsValue, Array) {
        let mut all = Vec::with_capacity(size as usize);
        pack(&mut |bytes| all.extend_from_slice(bytes));
        let made = Made {
            bytes: Load::new(&all),
            head: None,
            stamps: Vec::new(),
        };
        (stand::give(made), Array::new())
    }

    /// What the drawing thread has to know of a zone. It goes there as it is.
    pub fn facts_out(facts: Facts) -> (JsValue, JsValue) {
        (stand::give(facts), JsValue::UNDEFINED)
    }
    pub fn facts_in(v: JsValue) -> Option<Facts> {
        stand::take(&v)
    }

    /// Work that would hold up a picture: another thread does it.
    pub async fn aside<T: Send + 'static>(work: impl FnOnce() -> T + Send + 'static) -> T {
        let made = stand::aside(work).await;
        made.unwrap_or_else(|e| panic!("{}", gpu::js::message(&e)))
    }
    /// `aside` for a crowd's file. `Read::large` holds a browser's arrays, which can't go to another thread, and only a
    /// browser's loader fills it: it stays behind, and all else comes over.
    pub async fn crowd(open: impl FnOnce() -> Result<Read, String> + Send + 'static) -> Result<Read, String> {
        let made = aside(|| open().map(|r| (r.life, r.shown, r.moves, r.lite))).await;
        made.map(|(life, shown, moves, lite)| Read { life, shown, moves, lite, large: None })
    }

    #[cfg(test)]
    mod tests {
        use super::super::USE_AT;
        use super::*;
        use gpu::rows::{PageUse, TILE_BYTES};

        /// What the loader reads of an answer is what a browser's drawing worker reads of its bytes.
        #[test]
        fn an_answer_goes_from_thread_to_thread_as_it_is() {
            let mut bytes = vec![0; PAGES_AT + 3 * PAGE_BYTES as usize];
            bytemuck::cast_slice_mut::<_, u32>(&mut bytes[..12]).copy_from_slice(&[2, 1, 1]);
            for (page, what) in [PageUse::Model, PageUse::Copies].into_iter().enumerate() {
                let at = PAGES_AT + page * PAGE_BYTES as usize + USE_AT;
                let stamp = [what as u32, 40 + page as u32];
                bytes[at..at + 8].copy_from_slice(bytemuck::cast_slice(&stamp));
            }
            let sent = std::thread::spawn(move || Made::of(&bytes)).join().unwrap();
            assert_eq!(
                sent.bytes().length() as usize,
                PAGES_AT + 3 * PAGE_BYTES as usize
            );
            let counts = sent.head(|h| {
                let h = h.expect("pages have a head");
                (
                    h.record().kids.len(),
                    h.record().tex.len(),
                    h.coarser().len(),
                )
            });
            assert_eq!(counts, (2, 1, 1));
            assert_eq!([0, 1].map(|p| sent.stamp(p).part), [40, 41]);
            assert_eq!(sent.stamp(1).what, PageUse::Copies as u32);
            assert_eq!(sent.stamp(9), Stamp::default());

            let (tiles, given) = to_send(&vec![1; 2 * TILE_BYTES as usize]);
            assert_eq!(given.length(), 0);
            let tiles = Made::from(tiles).expect("tiles");
            assert!(tiles.head(|h| h.is_none()));
            assert!(Made::from(JsValue::UNDEFINED).is_none(), "a damaged one");

            let facts = Facts {
                live: vec![1.0, 2.0],
                ..Facts::default()
            };
            let (sent, _) = facts_out(facts.clone());
            assert_eq!(facts_in(sent.clone()), Some(facts));
            assert_eq!(facts_in(sent), None, "it went once");
        }
    }
}

/// Opens a crowd's file: a worker of a browser has no other thread for it.
#[cfg(target_arch = "wasm32")]
pub use here::aside as crowd;
#[cfg(all(feature = "native", not(target_arch = "wasm32")))]
pub use here::crowd;
