//! `samesolid <old.wshard> <new.wspack>`: whether the cook would make of a pack the same solid shapes, page by page, that a
//! finished large file holds. If it does, nobody walks differently.

use cook::{evaluate::Evaluator, scene, solid, texture::Pictures, wspack::Pack};
use format::solid::{SLOT, Solid};

fn aligned(b: &[u8]) -> Vec<u128> {
    let mut words = vec![0u128; b.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..b.len()].copy_from_slice(b);
    words
}
/// Every page as it is walked on, sorted, since their order doesn't matter.
fn pages(tables: &[u8], stored: &[u8]) -> Vec<Vec<u8>> {
    let words = aligned(tables);
    let s = Solid::parse(&bytemuck::cast_slice::<u128, u8>(&words)[..tables.len()], stored.len() as u64).expect("solid tables");
    let mut page = Box::new([0u32; SLOT]);
    let mut all: Vec<Vec<u8>> = (0..s.pages.len())
        .map(|i| {
            let e = &s.pages[i];
            page.fill(0);
            s.unpack(i, &stored[e.offset as usize..][..e.stored as usize], &mut page).expect("a page");
            bytemuck::cast_slice::<u32, u8>(&page[..]).to_vec()
        })
        .collect();
    all.sort_unstable();
    all
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let file = aligned(&std::fs::read(&a[0])?);
    let old = format::Shard::parse(&bytemuck::cast_slice::<u128, u8>(&file)[..std::fs::metadata(&a[0])?.len() as usize])?;
    let bytes = std::fs::read(&a[1])?;
    let pack = Pack::read(&bytes)?;
    let (src, sets, pictures) = (scene::sources(&pack)?, scene::sets(&pack)?, Pictures::new(&pack)?);
    let shaders = Evaluator::new(&pack, &pictures)?;
    let new = solid::solid(&pack, &src, &sets, shaders.as_ref())?;
    let (old, new) = (pages(old.solid, old.solid_pages), pages(&new.tables, &new.pages));
    let left = old.iter().filter(|p| new.binary_search(p).is_err()).count();
    println!("{}: solid pages {} ({} and {}, {left} of the old ones have none like them)", a[1], if old == new { "the same" } else { "OTHER" }, old.len(), new.len());
    Ok(())
}
