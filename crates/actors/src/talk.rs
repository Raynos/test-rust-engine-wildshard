//! What is said, and what comes after it. A talk is pages of data: this only finds the next one.

use format::NONE;
use format::life::{Condition, Life, Page, Talk, is, named};

/// What conditions ask for. What the engine doesn't know is 0, and so never happened.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Facts {
    /// Of the world's clock, 0 to 24.
    pub hour: f32,
    /// How often this actor was spoken to before.
    pub times: f32,
}
impl Facts {
    fn value(&self, fact: u32) -> f32 {
        const HOUR: u32 = named("hour");
        const TIMES: u32 = named("times");
        match fact {
            HOUR => self.hour,
            TIMES => self.times,
            _ => 0.0,
        }
    }
    fn hold(&self, life: &Life, first: u32, many: u32) -> bool {
        life.conditions[first as usize..][..many as usize].iter().all(|c: &Condition| {
            let mut v = self.value(c.fact);
            if c.of > 0 {
                v = v.rem_euclid(c.of as f32);
            }
            match c.is {
                is::EQUAL => v == c.value,
                is::NOT => v != c.value,
                is::LESS => v < c.value,
                _ => v > c.value,
            }
        })
    }
}

fn pages<'a>(life: &'a Life, of: &Talk) -> &'a [Page] {
    &life.pages[of.first_page as usize..][..of.pages as usize]
}
/// A page of a talk, counted from its first.
pub fn page(life: &Life, talk: u32, page: u32) -> &Page {
    &pages(life, &life.talks[talk as usize])[page as usize]
}
/// The page that a talk begins with. None: they have nothing to say just now.
pub fn first(life: &Life, talk: u32, facts: &Facts) -> Option<u32> {
    let all = pages(life, life.talks.get(talk as usize)?);
    let holds = |p: &Page| facts.hold(life, p.first_condition, p.conditions);
    all.iter().position(holds).map(|n| n as u32)
}
/// Which of a page's answers one can give, counted from its first.
pub fn answers<'a>(life: &'a Life, p: &'a Page, facts: &'a Facts) -> impl Iterator<Item = u32> + 'a {
    let own = &life.answers[p.first_answer as usize..][..p.answers as usize];
    let can = |a: &format::life::Answer| facts.hold(life, a.first_condition, a.conditions);
    (0u32..).zip(own).filter(move |(_, a)| can(a)).map(|(n, _)| n)
}
/// The page after this one, or after that answer to it. None: the talk is over. A page whose conditions don't hold is
/// passed over.
pub fn after(life: &Life, talk: u32, now: u32, answer: Option<u32>, facts: &Facts) -> Option<u32> {
    let own = page(life, talk, now);
    let mut next = match answer.filter(|&n| n < own.answers) {
        Some(n) => life.answers[(own.first_answer + n) as usize].next,
        None => own.next,
    };
    // Pages may lead in a ring, and none of them may hold.
    for _ in 0..life.talks[talk as usize].pages {
        if next == NONE {
            return None;
        }
        let p = page(life, talk, next);
        if facts.hold(life, p.first_condition, p.conditions) {
            return Some(next);
        }
        next = p.next;
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use format::life::Answer;

    /// Good evening, or else good day; then a question with an answer that only those have who come again.
    fn life() -> Life {
        let page = |next, first_condition, conditions| Page { next, first_condition, conditions, ..Default::default() };
        let when = |fact, is, value| Condition { fact: named(fact), is, value, of: 0 };
        let mut asks = page(NONE, 0, 0);
        asks.answers = 2;
        Life {
            talks: vec![Talk { pages: 4, ..Default::default() }],
            pages: vec![page(2, 0, 1), page(2, 0, 0), page(3, 2, 1), asks],
            answers: vec![
                Answer { next: 0, first_condition: 1, conditions: 1, ..Default::default() },
                Answer { next: NONE, ..Default::default() },
            ],
            conditions: vec![when("hour", is::MORE, 18.0), when("times", is::NOT, 0.0), when("never heard of", is::EQUAL, 1.0)],
            ..Default::default()
        }
    }
    #[test]
    fn a_talk_goes_through_the_pages_that_hold() {
        let l = life();
        let (day, evening) = (Facts { hour: 9.0, times: 0.0 }, Facts { hour: 20.0, times: 3.0 });
        assert_eq!((first(&l, 0, &day), first(&l, 0, &evening)), (Some(1), Some(0)));
        // The page between needs what nobody knows.
        assert_eq!(after(&l, 0, 1, None, &day), Some(3));
        let can = |f: &Facts| answers(&l, page(&l, 0, 3), f).collect::<Vec<_>>();
        assert_eq!((can(&day), can(&evening)), (vec![1], vec![0, 1]));
        assert_eq!(after(&l, 0, 3, Some(0), &evening), Some(0));
        assert_eq!(after(&l, 0, 3, Some(1), &evening), None);
        assert_eq!(first(&l, NONE, &day), None);
    }
    #[test]
    fn what_is_said_goes_round() {
        let mut l = life();
        let third = |value| Condition { fact: named("times"), is: is::EQUAL, value, of: 3 };
        l.conditions = vec![third(0.0), third(1.0), third(2.0)];
        for (i, p) in l.pages[..3].iter_mut().enumerate() {
            (p.first_condition, p.conditions) = (i as u32, 1);
        }
        let said = |times| first(&l, 0, &Facts { hour: 9.0, times }).unwrap();
        assert_eq!([0.0, 1.0, 2.0, 3.0, 4.0, 300.0].map(said), [0, 1, 2, 0, 1, 0]);
    }
    #[test]
    fn a_ring_of_pages_that_never_hold_has_an_end() {
        let mut l = life();
        for p in &mut l.pages[1..] {
            (p.first_condition, p.conditions, p.next) = (2, 1, 1);
        }
        l.pages[3].next = 1;
        assert_eq!(after(&l, 0, 0, None, &Facts::default()), None);
    }
}
