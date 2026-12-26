//! What a file marks as a look that keeps its picture far away, and whether a page can wear it: see `format::far`.

use format::types::cluster_flags::{DOUBLE_SIDED, FAR_LOOK, HAS_UV, LOOSE};
use format::{BAKED, Cluster, PAGE_SIZE, Page, Shard};

/// Shapes whose points keep a picture: with one side, with two, and those that no page would draw in it.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Marked {
    pub one: u32,
    pub two: u32,
    pub lost: u32,
}

/// Loose leaves have another use for the bit, and what has a place on a texture is no far shape.
fn keeps(c: &Cluster) -> bool {
    c.material == BAKED && c.flags & (HAS_UV | LOOSE) == 0 && c.flags & FAR_LOOK != 0
}

pub fn marked(file: &[u8]) -> Result<Marked, String> {
    let s = Shard::parse(file).map_err(|e| e.to_string())?;
    let bytes = s.decode_all_pages().map_err(|e| e.to_string())?;
    let mut m = Marked::default();
    let pages = bytes.as_chunks::<PAGE_SIZE>().0.iter().zip(s.tables.pages.iter());
    for (page, _) in pages.filter(|p| p.1.kind == format::page_kind::GEOMETRY) {
        let page = Page::parse(page).map_err(|e| e.to_string())?;
        for c in page.clusters.iter().filter(|c| keeps(c)) {
            if !format::far::worn(c.flags) {
                m.lost += 1;
            } else if c.flags & DOUBLE_SIDED != 0 {
                m.two += 1;
            } else {
                m.one += 1;
            }
        }
    }
    Ok(m)
}

/// A line for the check, or nothing where no look is marked. An error if some of it would be lost without a word.
pub fn said(file: &[u8]) -> Result<Option<String>, String> {
    let m = marked(file)?;
    if m.lost > 0 {
        return Err(format!("{} far shapes keep a picture that no page draws: they have holes or can be seen through", m.lost));
    }
    let all = m.one + m.two;
    Ok((all > 0).then(|| format!("{all} far shapes keep their picture, {} of them with two sides", m.two)))
}
