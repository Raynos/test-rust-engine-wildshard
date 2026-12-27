//! Do packs with tables open to the same thing here and in WebAssembly? The coder's guesses are sums with
//! fractions, so a machine that rounds one of them differently would read another group. `alike.sh` does it all:
//!   crates/format/examples/alike.sh <zone.wshard>...
//!
//! Hashes what comes out of every pack in a list from `cook`'s example `tables --packs`: for each its kind
//! (0 group, 1 near part of the group before it, 2 solid page; 3 is a tile, from the example `pictures --packs`) and its length, a u32 each, then its bytes,
//! filled up to 4. `alike.mjs` runs the same code in node, writes its hashes beside the list, and this
//! compares them with its own.

use format::coder::{Tables, picture, solid};
use format::zone::Blocks;
use format::group::Group;

/// A hash for each pack.
fn open(b: &[u8]) -> Vec<[u8; 16]> {
    let t = Tables::ours();
    let word = |at: usize| u32::from_le_bytes(b[at..at + 4].try_into().expect("4 bytes")) as usize;
    let (mut base, mut near) = (Group::default(), Group::default());
    let mut out = vec![];
    let mut at = 0;
    while at < b.len() {
        let (kind, len) = (word(at), word(at + 4));
        let pack = &b[at + 8..at + 8 + len];
        at += 8 + len.next_multiple_of(4);
        out.push(match kind {
            0 => {
                t.read(pack, None, &mut base).expect("a group");
                of(&base)
            }
            1 => {
                t.read(pack, Some(&base), &mut near).expect("a near part");
                of(&near)
            }
            3 => {
                let mut tile = vec![];
                picture::Opener::ours().open(t, pack, Blocks::Astc, &mut tile).expect("a tile");
                format::hash16(&tile)
            }
            _ => {
                let p = solid::unpack(t, pack).expect("a solid page");
                let mut all = p.kind.to_le_bytes().to_vec();
                p.origin.iter().chain([&p.step]).for_each(|v| all.extend(v.to_bits().to_le_bytes()));
                all.extend(bytemuck::cast_slice::<_, u8>(&p.points));
                all.extend(bytemuck::cast_slice::<_, u8>(&p.tris));
                all.extend(&p.kinds);
                format::hash16(&all)
            }
        });
    }
    out
}

/// The line form has every number of a group in it, and nothing else.
fn of(g: &Group) -> [u8; 16] {
    let mut line = vec![];
    g.write_line(&mut line).expect("a line form");
    format::hash16(&line)
}

/// For node: room for `n` bytes.
#[unsafe(no_mangle)]
pub extern "C" fn room(n: usize) -> *mut u8 {
    Vec::leak(vec![0u8; n]).as_mut_ptr()
}
/// For node: opens the list, and returns where its hashes are. There are as many as packs.
/// # Safety
/// `p` is from `room(n)`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn hashes(p: *const u8, n: usize) -> *const u8 {
    let list = open(unsafe { std::slice::from_raw_parts(p, n) });
    let mut out = (list.len() as u32).to_le_bytes().to_vec();
    out.extend(list.iter().flatten());
    Vec::leak(out).as_ptr()
}

fn main() {
    let lists: Vec<String> = std::env::args().skip(1).collect();
    assert!(!lists.is_empty(), "which lists?");
    for f in lists {
        let here = open(&std::fs::read(&f).expect("reads the list"));
        let there = std::fs::read(f.clone() + ".hashes").expect("reads node's hashes");
        let there = there.as_chunks::<16>().0;
        let differ = here.iter().zip(there).filter(|(a, b)| a != b).count();
        println!("{f}: {} packs here, {} there, {differ} differ", here.len(), there.len());
        assert!(!here.is_empty() && here.len() == there.len() && differ == 0);
    }
}
