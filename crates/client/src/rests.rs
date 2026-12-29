//! Where a zone is too large for the page store, detail begins low and grows, because nobody knows yet what fits: see
//! `stream::Rested`. But the places where people arrive are always the same. What held there comes with the world, one line for
//! each in the head of its `.traits`, and what held on the last visit is kept by the browser, in the same form:
//!
//! `rests <zone> <pages of the store> <cell x> <cell z> <x> <y> <z> <looking x> <y> <z> <halvings>`
//!
//! In the browser's lines the zone is its file, so that a new one begins anew.

use std::fmt::Write;

use stream::{Rested, WorldPos};

/// The browser keeps no more of them. A line has about 90 letters.
pub const MOST: usize = 200;

#[derive(Clone, Debug, PartialEq)]
pub struct Line {
    pub zone: String,
    pub pages: u32,
    pub rest: Rested,
}

/// Lines about anything else are left out, and so is one that can't be read: then detail grows there as before.
pub fn read(text: &str) -> Vec<Line> {
    text.lines().filter_map(line).collect()
}

fn line(text: &str) -> Option<Line> {
    let mut words = text.strip_prefix("rests ")?.split_whitespace();
    let (zone, pages) = (words.next()?.to_string(), words.next()?.parse().ok()?);
    let mut cell = || words.next()?.parse::<i32>().ok();
    let cell = [cell()?, cell()?];
    let n: Vec<f32> = words.map(|w| w.parse().ok().filter(|n: &f32| n.is_finite())).collect::<Option<_>>()?;
    let [x, y, z, dx, dy, dz, down] = n[..] else { return None };
    Some(Line { zone, pages, rest: Rested { at: WorldPos { cell, m: [x, y, z] }, dir: [dx, dy, dz], down } })
}

pub fn write(lines: &[Line]) -> String {
    let mut out = String::new();
    for Line { zone, pages, rest: Rested { at, dir, down } } in lines {
        let ([cx, cz], [x, y, z], [dx, dy, dz]) = (at.cell, at.m, *dir);
        let _ = writeln!(out, "rests {zone} {pages} {cx} {cz} {x:.1} {y:.1} {z:.1} {dx:.2} {dy:.2} {dz:.2} {down:.2}");
    }
    out
}

/// Those of one zone for a store of so many pages: what held in the largest one that isn't larger holds in this one too.
pub fn fitting<'a>(lines: &'a [Line], zone: &'a str, pages: u32) -> impl Iterator<Item = &'a Line> {
    let own = move |l: &&Line| l.zone == zone && l.pages <= pages;
    let most = lines.iter().filter(own).map(|l| l.pages).max();
    lines.iter().filter(own).filter(move |l| Some(l.pages) == most)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(zone: &str, pages: u32, x: f32) -> Line {
        let rest = Rested { at: WorldPos::new(24, -7, [x, -22.5, 117.5]), dir: [0.0, 0.0, -1.0], down: 1.25 };
        Line { zone: zone.into(), pages, rest }
    }

    #[test]
    fn what_held_comes_back_as_it_was_written() {
        let all = [at("city", 62_000, -3.5), at("city", 6_820, 8.0)];
        assert_eq!(read(&write(&all)), all);
        let head = format!("world 1\nhome village\n{}hero spirit\nrests city 62000 1\nrests city x 1 2 3 4 5 6 7 8 9\n", write(&all));
        assert_eq!(read(&head), all, "what is about something else or broken is left out");
        assert!(read("rests city 6820 24 -7 1 2 3 0 0 -1 inf\n").is_empty());
    }

    #[test]
    fn a_smaller_store_never_begins_with_what_held_in_a_larger_one() {
        let all = [at("city", 62_000, 1.0), at("city", 54_000, 2.0), at("city", 54_000, 3.0), at("hills", 6_820, 4.0)];
        let x = |zone, pages| fitting(&all, zone, pages).map(|l| l.rest.at.m[0]).collect::<Vec<_>>();
        assert_eq!([x("city", 70_000), x("city", 62_000), x("city", 60_000), x("city", 6_820)], [vec![1.0], vec![1.0], vec![2.0, 3.0], vec![]]);
        assert_eq!(x("hills", 62_000), [4.0]);
    }
}
