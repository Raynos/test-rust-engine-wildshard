//! Which coarser groups each group hangs on: `Links::kids` turned round. The streamer gets them with
//! every answer, because a group that is seen may lack one that nobody sees.
//!
//! Made when a zone opens, so the tables on disk needn't have it.

use stream::meta::MAX_PARENTS;

use crate::links::Links;
use crate::slim::Numbers;

pub struct Ups {
    /// By group number, and one more: where its coarser groups begin in `ups`.
    first: Vec<u32>,
    ups: Numbers,
}

impl Ups {
    pub fn of(links: &Links, groups: u32) -> Ups {
        let mut first = vec![0u32; groups as usize + 1];
        for up in 0..groups {
            for k in links.kids(up) {
                first[k[3] as usize + 1] += 1;
            }
        }
        for g in 0..groups as usize {
            first[g + 1] += first[g];
        }
        let mut next = first.clone();
        let mut ups = Numbers::zeros(first[groups as usize] as usize, groups);
        for up in 0..groups {
            for k in links.kids(up) {
                let at = &mut next[k[3] as usize];
                ups.set(*at as usize, up);
                *at += 1;
            }
        }
        Ups { first, ups }
    }

    /// How many bytes it takes in memory.
    pub fn bytes(&self) -> usize {
        self.first.len() * 4 + self.ups.bytes()
    }

    /// The coarser groups of one, as `links::kid_from` reads them. No more than the streamer takes.
    pub fn of_group<'a>(
        &'a self,
        links: &'a Links,
        group: u32,
    ) -> impl Iterator<Item = &'a [u32; 8]> {
        let [from, to] = [0, 1].map(|i| self.first[group as usize + i] as usize);
        let ups = (from..to).take(MAX_PARENTS);
        ups.map(|i| links.said(self.ups.get(i)))
    }
}
