//! What a page has to know of every kind of zone before a file of it is open: how large it is, what
//! stands in for it on top of all, what it takes of each table and how it is lit. The `tables` program
//! writes it for all kinds of a world into one file, `name.kinds` beside `name.wsworld`. With that a zone
//! is only opened when the player comes near. Without it all are opened at the start.

use bytemuck::{Pod, Zeroable};
use format::Space;
use stream::seats::Needs;

use crate::needs;
use crate::zone::{Facts, Head};

/// The first bytes of the file.
const MAGIC: [u8; 8] = *b"WSKINDS1";

/// Words of a table of final colours.
pub const GRADE_WORDS: usize = gpu::rows::GRADE_SIDE.pow(3) as usize;

#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq, Pod, Zeroable)]
pub struct Brief {
    /// `root_hash` of the file that this is about.
    pub hash: [u8; 32],
    pub head: Head,
    pub needs: Needs,
    /// Its first space, if it has any `spaces`. Blocks of zones are lit by the mean of these.
    pub space: Space,
    pub spaces: u32,
    pub parts: u32,
    pub movers: u32,
    pub jobs: u32,
    /// Tables of final colours.
    pub grades: u32,
    /// Tiles of the picture that lies whole on the card, `Facts::whole`, or 0.
    pub whole: u32,
}

/// Changes with the code that makes these numbers, as `Links` has it for the tables.
fn made_by() -> u64 {
    env!("KINDS_MADE_BY").parse().unwrap_or(0)
}

impl Brief {
    pub fn of(hash: [u8; 32], f: &Facts) -> Brief {
        Brief {
            hash,
            head: f.head,
            needs: needs::of(f),
            space: f.spaces.first().copied().unwrap_or(Space::zeroed()),
            spaces: f.spaces.len() as u32,
            parts: f.parts.len() as u32,
            movers: f.movers.len() as u32,
            jobs: f.jobs.len() as u32,
            grades: (f.grades.len() / GRADE_WORDS) as u32,
            whole: f.whole().map_or(0, |w| w.count()),
        }
    }
}

pub fn to_bytes(all: &[Brief]) -> Vec<u8> {
    let mut out = MAGIC.to_vec();
    out.extend(made_by().to_le_bytes());
    out.extend(bytemuck::cast_slice(all));
    out
}

/// The list in a file, or nothing if it was made by other code.
pub fn read(file: &[u8]) -> Option<Vec<Brief>> {
    let (magic, rest) = file.split_first_chunk::<8>()?;
    let (by, rest) = rest.split_first_chunk::<8>()?;
    if *magic != MAGIC || u64::from_le_bytes(*by) != made_by() {
        return None;
    }
    // The bytes may lie anywhere.
    let mut all = vec![Brief::zeroed(); rest.len() / size_of::<Brief>()];
    let to: &mut [u8] = bytemuck::cast_slice_mut(&mut all);
    (to.len() == rest.len()).then(|| to.copy_from_slice(rest))?;
    Some(all)
}

/// Is a list about just these files?
pub fn is_about<'a>(all: &[Brief], hashes: impl ExactSizeIterator<Item = &'a [u8; 32]>) -> bool {
    all.len() == hashes.len() && all.iter().zip(hashes).all(|(b, h)| b.hash == *h)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_list_survives_the_trip_and_belongs_to_its_files_only() {
        let facts = Facts {
            spaces: vec![
                Space {
                    grade: 7,
                    ..Space::zeroed()
                };
                3
            ],
            grades: vec![0; 2 * GRADE_WORDS],
            ..Facts::default()
        };
        let all = [1, 2].map(|n| Brief::of([n; 32], &facts));
        assert_eq!(
            (all[0].spaces, all[0].grades, all[0].space.grade),
            (3, 2, 7)
        );
        let bytes = to_bytes(&all);
        let read = |bytes: &[u8], hashes: &[[u8; 32]]| {
            read(bytes).filter(|all| is_about(all, hashes.iter()))
        };
        let hashes = [[1; 32], [2; 32]];
        assert_eq!(read(&bytes, &hashes).as_deref(), Some(&all[..]));
        // Also from a place that no number may start at.
        let odd = [&[0], &bytes[..]].concat();
        assert_eq!(read(&odd[1..], &hashes).as_deref(), Some(&all[..]));
        assert_eq!(read(&bytes, &[[1; 32], [3; 32]]), None, "another file");
        assert_eq!(read(&bytes, &hashes[..1]), None, "another world");
        assert_eq!(read(&bytes[..bytes.len() - 1], &hashes), None, "cut short");
        let mut old = bytes.clone();
        old[9] ^= 1;
        assert_eq!(read(&old, &hashes), None, "made by other code");
        assert_eq!(read(&[], &hashes), None);
    }

    #[test]
    fn a_kind_takes_less_than_a_kilobyte() {
        assert!(size_of::<Brief>() < 1000, "{}", size_of::<Brief>());
    }
}
