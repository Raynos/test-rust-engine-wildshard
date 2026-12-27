//! Which coarser groups each group hangs on: `Links::kids` turned round. The streamer gets them with
//! every answer, because a group that is seen may lack one that nobody sees.
//!
//! Made when a zone opens, so the tables on disk needn't have it.

use format::NONE;
use stream::meta::MAX_PARENTS;

use crate::links::Links;

pub struct Ups {
    /// By group number, and one more: where its coarser groups begin in `ups`.
    first: Vec<u32>,
    ups: Vec<u32>,
    /// By group number: a coarser group, and the place in its list. That entry says what the group is.
    /// `NONE` for the top group, which is in no list.
    own: Vec<[u32; 2]>,
}

impl Ups {
    pub fn of(links: &Links, groups: u32) -> Ups {
        let mut own = vec![[NONE; 2]; groups as usize];
        let mut first = vec![0u32; groups as usize + 1];
        for up in 0..groups {
            for (bit, k) in links.kids(up).iter().enumerate() {
                first[k[3] as usize + 1] += 1;
                own[k[3] as usize] = [up, bit as u32];
            }
        }
        for g in 0..groups as usize {
            first[g + 1] += first[g];
        }
        let mut next = first.clone();
        let mut ups = vec![0; first[groups as usize] as usize];
        for up in 0..groups {
            for k in links.kids(up) {
                let at = &mut next[k[3] as usize];
                ups[*at as usize] = up;
                *at += 1;
            }
        }
        Ups { first, ups, own }
    }

    /// How many bytes it takes in memory.
    pub fn bytes(&self) -> usize {
        (self.first.len() + self.ups.len() + self.own.len() * 2) * 4
    }

    /// The coarser groups of one, as `links::kid_from` reads them. No more than the streamer takes.
    pub fn of_group<'a>(
        &'a self,
        links: &'a Links,
        group: u32,
    ) -> impl Iterator<Item = &'a [u32; 8]> {
        let [from, to] = [0, 1].map(|i| self.first[group as usize + i] as usize);
        let ups = self.ups[from..to].iter().take(MAX_PARENTS);
        ups.map(|&up| match self.own[up as usize] {
            [NONE, _] => &links.top,
            [over, bit] => &links.kids(over)[bit as usize],
        })
    }
}
