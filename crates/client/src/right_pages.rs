//! For tests: does the card hold the page that was asked for, wherever a drawn cluster looks for it? With `?pieces=2` the
//! page keeps a sum of each page it writes, and `engine2.checkPages()` reads the pool back and compares. The camera has to
//! rest meanwhile. A page in a wrong place would be a hole or a wild triangle.

use gpu::pools::Reader;
use gpu::rows::{NEAR_AT, NONE, PAGE_BYTES, PIECE_BYTES};

/// A page that should lie on the card: its slot, its first piece, its KiB, its sum, and what its header should say of its
/// near page.
#[derive(Clone, Copy, Debug)]
pub struct Should {
    pub slot: u32,
    pub at: u32,
    pub kib: u8,
    pub sum: u32,
    pub near: Option<u32>,
}

/// The word that changes on the card is left out.
pub fn sum(page: &[u32]) -> u32 {
    let mut h = 0x811c_9dc5u32;
    for (i, &w) in page.iter().enumerate() {
        h = (h ^ if i == NEAR_AT as usize / 4 { 0 } else { w }).wrapping_mul(0x0100_0193).rotate_left(5);
    }
    h
}

/// What is wrong with one page, if anything is. `lies` starts where it should.
fn wrong(s: &Should, lies: &[u32]) -> Option<String> {
    let page = &lies[..s.kib as usize * 256];
    let near = page[NEAR_AT as usize / 4];
    if sum(page) != s.sum {
        return Some(format!("slot {} at piece {}: page {} lies there, or part of another", s.slot, s.at, page[1]));
    }
    let should = s.near.filter(|&n| n != near)?;
    Some(format!("slot {} at piece {}: its near page is {near}, should be {should}", s.slot, s.at))
}

/// Pages looked at, wrong ones, and what the first few of those are.
pub async fn check(reader: Reader, mut all: Vec<Should>) -> Result<(u32, u32, String), String> {
    const ROOMS: u32 = 2048;
    all.retain(|s| s.at != NONE);
    all.sort_unstable_by_key(|s| s.at);
    let (mut bad, mut first, mut at) = (0, Vec::new(), 0);
    while at < all.len() {
        let room = all[at].at / (PAGE_BYTES / PIECE_BYTES);
        let words = reader.read(room, ROOMS).await?;
        while let Some(s) = all.get(at) {
            let from = ((s.at - room * (PAGE_BYTES / PIECE_BYTES)) * PIECE_BYTES / 4) as usize;
            if from >= words.len() {
                break;
            }
            if let Some(why) = wrong(s, &words[from..]) {
                bad += 1;
                if first.len() < 5 {
                    first.push(why);
                }
            }
            at += 1;
        }
    }
    Ok((all.len() as u32, bad, first.join("; ")))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_page_in_a_wrong_place_is_found() {
        let mut page: Vec<u32> = (0..512).collect();
        let s = Should { slot: 3, at: 5, kib: 2, sum: sum(&page), near: Some(7) };
        page[14] = 7;
        assert_eq!(wrong(&s, &page), None);
        page[14] = 0;
        assert!(wrong(&s, &page).unwrap().contains("near page is 0, should be 7"));
        page[14] = 7;
        page[511] ^= 1;
        assert!(wrong(&s, &page).unwrap().contains("page 1 lies there"));
    }
}
