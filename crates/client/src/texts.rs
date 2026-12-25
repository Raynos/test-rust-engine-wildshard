//! What somebody on foot has to know of a kind of zone besides its solid ground: `name.walk` beside `name.wshard`, which
//! the program `tables` writes. In it are the zone's winds with the things that can be pushed over, its water, and the
//! solid shapes of what carries people. A zone without that file has nothing of the sort.
//!
//! A world may have any number of kinds, so these come for the zones round the camera and go when they are far. The
//! ground of a zone counts as missing until its text is there: `Feet::arrived`.

use std::collections::BTreeMap;

use touch::{Carries, Loose, Water, Winds};

/// Seconds after which an answer counts as lost, and until it is asked for again if none can be had.
const PATIENCE: f64 = 8.0;
const AGAIN: f64 = 1.0;
/// Times it is asked for. After that they go without, until they come back to the zone.
const TRIES: u32 = 3;

#[derive(Default)]
pub struct Texts {
    pub winds: Option<Winds>,
    pub loose: Option<Loose>,
    pub water: Option<Water>,
    pub carries: Option<Carries>,
}

/// The first line of each part.
const HEADS: [&str; 3] = ["winds 1", "water 1", "carries 1"];

/// The winds with the loose things, the water, and what carries people, each as a text of its own or empty.
pub fn parts(text: &str) -> [String; 3] {
    let mut parts = [const { String::new() }; 3];
    let mut now = None;
    for line in text.lines() {
        now = HEADS.iter().position(|h| *h == line.trim()).or(now);
        if let Some(i) = now {
            parts[i] += line;
            parts[i].push('\n');
        }
    }
    parts
}

impl Texts {
    /// From the texts of the parts, one after another. A part with a fault is left out, and the others hold.
    pub fn read(text: &str) -> (Texts, Vec<String>) {
        let [winds, water, carries] = parts(text);
        let mut faults = Vec::new();
        let mut all = Texts::default();
        if !winds.is_empty() {
            all.winds = Winds::read(&winds).map_err(|e| faults.push(e)).ok();
            let loose = Loose::read_all(&winds).map_err(|e| faults.push(e)).ok();
            all.loose = loose.and_then(|mut l| l.pop()).map(|l| l.1);
        }
        if !water.is_empty() {
            all.water = Water::read(&water).map_err(|e| faults.push(e)).ok();
        }
        if !carries.is_empty() {
            all.carries = Carries::read(&carries).map_err(|e| faults.push(e)).ok();
        }
        (all, faults)
    }
}

enum Is {
    /// When, and how often so far.
    Asked(f64, u32),
    /// It waits until the feet can have it.
    Here(Box<Texts>),
    Told,
}

/// How far each kind of zone is.
#[derive(Default)]
pub struct Heard {
    of: BTreeMap<u32, Is>,
    /// The last one that `round` gave.
    last: Option<u32>,
}

#[derive(Debug, PartialEq)]
pub enum Now {
    /// Nothing is to be done.
    Rest,
    Ask,
    /// Nothing can be had, and they go without.
    GiveUp,
}

impl Heard {
    /// Somebody may soon be in such a zone.
    pub fn wants(&mut self, zone: u32, now: f64) -> Now {
        let is = self
            .of
            .entry(zone)
            .or_insert(Is::Asked(f64::NEG_INFINITY, 0));
        match is {
            Is::Asked(at, tries) if now - *at > PATIENCE => {
                if *tries == TRIES {
                    *is = Is::Here(Box::default());
                    return Now::GiveUp;
                }
                (*at, *tries) = (now, *tries + 1);
                Now::Ask
            }
            _ => Now::Rest,
        }
    }

    /// An answer. None: there was none, and it is worth another try.
    pub fn came(&mut self, zone: u32, texts: Option<Texts>, now: f64) {
        let Some(is) = self.of.get_mut(&zone) else {
            return;
        };
        if let Is::Asked(at, _) = is {
            match texts {
                Some(texts) => *is = Is::Here(Box::new(texts)),
                None => *at = now - PATIENCE + AGAIN,
            }
        }
    }

    /// Gives those that are here to whoever takes them. It gives back what it can't take yet.
    pub fn give(&mut self, mut to: impl FnMut(u32, Texts) -> Option<Texts>) {
        for (zone, is) in &mut self.of {
            if let Is::Here(texts) = is {
                match to(*zone, std::mem::take(texts)) {
                    Some(back) => **texts = back,
                    None => *is = Is::Told,
                }
            }
        }
    }

    /// Another zone in each frame: it may go if nobody is near.
    pub fn round(&mut self) -> Option<u32> {
        let after = |last: u32| self.of.range(last + 1..).next();
        let next = self.last.and_then(after).or(self.of.first_key_value());
        self.last = next.map(|n| *n.0);
        self.last
    }
    pub fn left(&mut self, zone: u32) {
        self.of.remove(&zone);
    }
    pub fn count(&self) -> usize {
        self.of.len()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn one_file_has_all_parts_and_a_broken_one_is_left_out() {
        let winds = "winds 1\nlift a 0 0 -6 20 2 12\n";
        let water = "water 1\ncell 2\nrow 0 0 -5 0*4\n";
        let (all, faults) = Texts::read(&format!("{winds}{water}carries 1\n"));
        assert!(faults.is_empty(), "{faults:?}");
        assert!(all.winds.is_some() && all.loose.is_none() && all.carries.is_some());
        assert_eq!(all.water, Water::read(water).ok());
        let (all, faults) = Texts::read(&format!("{winds}water 1\nrow what\ncarries 1\n"));
        assert_eq!(faults.len(), 1);
        assert!(all.winds.is_some() && all.water.is_none() && all.carries.is_some());
        let (none, faults) = Texts::read("");
        assert!(faults.is_empty() && none.winds.is_none());
    }

    #[test]
    fn it_is_asked_for_again_and_in_the_end_they_go_without() {
        let mut h = Heard::default();
        assert_eq!([0.0, 1.0].map(|t| h.wants(3, t)), [Now::Ask, Now::Rest]);
        h.came(3, None, 2.0);
        assert_eq!([2.5, 3.1].map(|t| h.wants(3, t)), [Now::Rest, Now::Ask]);
        // No answer at all.
        assert_eq!([9.0, 11.2].map(|t| h.wants(3, t)), [Now::Rest, Now::Ask]);
        assert_eq!(h.wants(3, 20.0), Now::GiveUp);
        let mut got = vec![];
        h.give(|z, _| {
            got.push(z);
            None
        });
        // An answer that is late changes nothing.
        h.came(3, Some(Texts::default()), 21.0);
        h.give(|_, t| Some(t));
        assert_eq!((got, h.wants(3, 99.0)), (vec![3], Now::Rest));
    }

    #[test]
    fn who_cant_take_it_yet_gets_it_later_and_all_come_round() {
        let mut h = Heard::default();
        for z in [0, 4, 9] {
            h.wants(z, 0.0);
            h.came(z, Some(Texts::default()), 0.0);
        }
        h.give(|z, t| (z == 4).then_some(t));
        let mut late = vec![];
        h.give(|z, _| {
            late.push(z);
            None
        });
        assert_eq!(late, [4]);
        let seen: Vec<u32> = (0..6).filter_map(|_| h.round()).collect();
        assert_eq!(seen, [0, 4, 9, 0, 4, 9]);
        h.left(4);
        assert_eq!((h.count(), h.wants(4, 1.0)), (2, Now::Ask));
        // It left while it was asked for: what comes then is of no use, and does no harm.
        h.left(9);
        h.came(9, Some(Texts::default()), 2.0);
        assert_eq!(h.count(), 2);
    }
}
