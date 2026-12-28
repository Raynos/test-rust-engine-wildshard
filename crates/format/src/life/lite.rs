//! The `.wslite` file: what lives in a zone, for phones. `cook lite` makes it from the finished `.wslife`, and says there how
//! coarse it had to become so that all of it takes no more than [`MOST_ON_CARD`] of the graphics card.
//!
//! Everybody's farthest shape, all movements and the picture are always on the card. The finer shapes lie in the file one by one,
//! and only those of the nearest are on the card: in seats of one size, of which there are always as many. So the memory is the
//! same wherever somebody goes. The other chunks are those of a `.wslife`.
//!
//! In here a [`Form`](super::Form)'s first three levels are numbers of [`Shape`], and only the last is a list of `BODY`.

use super::{Body, KNOWN as LIFE, LEVELS, Life, MAGIC as WHOLE, Moves, Part, Shown, container, list, run, sound, tag, text};
use crate::read::{Error, Result, Root};
use crate::types::records;
use crate::hash16;
use bytemuck::{Pod, Zeroable};

pub const MAGIC: [u8; 8] = *b"WSLITE1\n";
/// Another number, another reader: a page refuses what it wasn't made for.
pub const MAJOR: u16 = 1;
/// Bytes on the card, all together. The largest zone of today needs nearly all of it.
pub const MOST_ON_CARD: usize = 5_800_000;
/// Triangles of a shape: of whoever one talks to, of somebody near, and far away.
pub const TRIANGLES: [usize; 3] = [6000, 1500, 300];
/// So many of the fine shapes are there at once, and so many of the middle ones.
pub const SEATS: [usize; 2] = [2, 10];
/// Kinds of seats: that of a fine shape, and that of a middle one.
pub const FINE: usize = 0;
pub const MIDDLE: usize = 1;

/// What the chunks for phones are called.
pub mod own {
    pub const HEAD: [u8; 4] = *b"HEAD";
    pub const SHAP: [u8; 4] = *b"SHAP";
    /// Each shape by itself, packed with zstd.
    pub const FINE: [u8; 4] = *b"FINE";
}
const KNOWN: &[([u8; 4], usize)] = &{
    let mut all = [(own::HEAD, size_of::<Head>()); LIFE.len() + 3];
    all[1] = (own::SHAP, size_of::<Shape>());
    all[2] = (own::FINE, 1);
    let mut i = 0;
    while i < LIFE.len() {
        all[i + 3] = LIFE[i];
        i += 1;
    }
    all
};

records! {
    Head = 64 {
        /// The first bytes of the hash of the `.wslife` that this was made from.
        of: [u32; 4],
        /// Steps of a shift, as [`super::few`] has them.
        coarse: u32,
        /// Corners and indexes that a seat has room for, by its kind.
        room: [[u32; 2]; 2],
        seats: [u32; 2],
        /// The picture's width and height, and how many sizes of it there are. 0: there is none.
        picture: [u32; 2],
        sizes: u32,
        reserved: [u32; 2],
    }
    /// One that is on the card only while somebody near needs it.
    Shape = 24 {
        /// Bytes of `FINE`.
        first: u32,
        bytes: u32,
        /// How long they are once unpacked.
        whole: u32,
        corners: u32,
        indexes: u32,
        /// Which kind of seat it takes.
        kind: u32,
    }
}

/// What a page needs beside [`Life`] and [`Shown`].
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Lite {
    pub head: Head,
    pub shapes: Vec<Shape>,
    fine: Vec<u8>,
    bones: u32,
}
/// Texels of one of the picture's sizes, and the bytes of its blocks.
pub fn sizes(picture: [u32; 2], many: u32) -> impl Iterator<Item = ([u32; 2], usize)> {
    (0..many).map(move |n| {
        let side = picture.map(|s| (s >> n).max(1));
        (side, side.iter().map(|s| s.div_ceil(4) as usize).product::<usize>() * 16)
    })
}
/// Which file this is made from.
pub fn mark(whole: &[u8]) -> [u32; 4] {
    let h = hash16(whole);
    std::array::from_fn(|k| u32::from_le_bytes(std::array::from_fn(|i| h[k * 4 + i])))
}

impl Lite {
    /// Its `Shown::picture` are ASTC blocks, the largest size first.
    pub fn read(file: &[u8]) -> Result<(Life, Shown, Self)> {
        let unpack = |raw: Vec<u8>, moves: &[_], coarse| Ok((Body::unpack(&raw, moves, Some(coarse))?, ()));
        Self::with(file, unpack).map(|(life, shown, lite, ())| (life, shown, lite))
    }
    /// The same for a page: its movements wait until the card takes them.
    pub fn open(file: &[u8]) -> Result<(Life, Shown, Self, Moves<Vec<u8>>)> {
        Self::with(file, |raw, moves, coarse| Body::open(raw, moves, Some(coarse)))
    }
    fn with<T>(file: &[u8], unpack: impl FnOnce(Vec<u8>, &[(u32, u32)], u32) -> Result<(Body, T)>) -> Result<(Life, Shown, Self, T)> {
        if file.starts_with(&WHOLE) {
            return Err(Error::Bad("a file for phones"));
        }
        let root = Root::open(file, MAGIC, MAJOR, KNOWN)?;
        let life = Life::tables(&root, file)?;
        let heads: Vec<Head> = list(&root, own::HEAD, file)?;
        let head = *heads.first().ok_or(Error::Short("the head"))?;
        sound((1..=64).contains(&head.coarse), "the steps of a shift")?;
        let (body, moves) = unpack(list(&root, tag::BODY, file)?, &life.moments(), head.coarse)?;
        let shapes: Vec<Shape> = list(&root, own::SHAP, file)?;
        let fine: Vec<u8> = list(&root, own::FINE, file)?;
        for s in &shapes {
            run(s.first, s.bytes, fine.len(), "a shape")?;
            let room = head.room.get(s.kind as usize).ok_or(Error::Bad("a shape's kind"))?;
            sound(s.corners <= room[0] && s.indexes <= room[1] && s.whole < 1 << 21, "a shape")?;
        }
        let has = |l: [u32; LEVELS]| l[..3].iter().all(|&s| (s as usize) < shapes.len()) && (l[3] as usize) < body.lists.len();
        sound(life.forms.iter().all(|f| has(f.levels)), "a form's level")?;
        let fits = head.room[0][0].max(head.room[1][0]) <= 1 << 16 && head.seats[0] + head.seats[1] <= 64;
        sound(fits && head.seats.iter().all(|&s| s > 0), "its seats")?;
        let picture: Vec<u8> = list(&root, tag::PICT, file)?;
        let [w, h] = head.picture;
        sound(w <= 4096 && h <= 4096 && w % 4 == 0 && h % 4 == 0 && head.sizes <= 13, "its picture")?;
        sound(sizes(head.picture, head.sizes).map(|s| s.1).sum::<usize>() == picture.len(), "its picture")?;
        let shown = Shown { code: text(&root, tag::WGSL, file)?, picture, body };
        let bones = shown.body.bones;
        Ok((life, shown, Self { head, shapes, fine, bones }, moves))
    }
    /// The corners and indexes of a shape. They were counted when the file was made, and are again here.
    pub fn shape(&self, n: u32) -> Result<Body> {
        let s = self.shapes.get(n as usize).ok_or(Error::Bad("a shape"))?;
        let packed = &self.fine[s.first as usize..][..s.bytes as usize];
        let mut raw = vec![0; s.whole as usize];
        let long = ruzstd::decoding::FrameDecoder::new().decode_all(packed, &mut raw);
        sound(long.is_ok_and(|n| n == raw.len()), "a shape")?;
        let b = Body::shape(&raw, self.bones)?;
        let one = b.lists.len() == 1 && b.lists[0].base == 0;
        sound(one && b.corners.len() == s.corners as usize * super::CORNER && b.indexes.len() == s.indexes as usize, "a shape")?;
        Ok(b)
    }
    /// By moment: the first of its bones, and over that how many it has.
    pub fn moments(life: &Life) -> Vec<u32> {
        let mut at = 0;
        let each = life.moments().into_iter().flat_map(|(many, bones)| (0..many).map(move |_| bones));
        each.map(|bones| {
            let one = at | bones << 24;
            at += bones;
            one
        }).collect()
    }
}
/// The whole file. It is read again before anybody gets it.
pub fn write(parts: &[Part]) -> Result<Vec<u8>> {
    let out = container(MAGIC, MAJOR, KNOWN, parts)?;
    Lite::read(&out)?;
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_page_refuses_what_it_was_not_made_for() {
        assert_eq!(Lite::read(b"WSLIFE1\n12345678"), Err(Error::Bad("a file for phones")));
        assert_eq!(Lite::read(b"WSLITE2\n12345678"), Err(Error::Magic));
        // A later kind of the same file.
        let mut file = container(MAGIC, MAJOR + 1, KNOWN, &[]).unwrap();
        assert!(Lite::read(&file).is_err());
        file = container(MAGIC, MAJOR, KNOWN, &[]).unwrap();
        assert_eq!(Lite::read(&file), Err(Error::Short("the head")));
    }
    #[test]
    fn the_sizes_of_a_picture() {
        let all: Vec<_> = sizes([64, 16], 5).collect();
        assert_eq!(all, [([64, 16], 1024), ([32, 8], 256), ([16, 4], 64), ([8, 2], 32), ([4, 1], 16)]);
    }
}
