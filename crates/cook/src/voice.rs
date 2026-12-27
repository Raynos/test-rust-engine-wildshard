//! `cook voice`: the `.wsvoice` beside a `.wslife`, from a folder of recordings. Each is an Ogg Opus file of one channel,
//! named as a page of a talk calls it. What can be the first thing somebody says goes to the beginning of the file.

use crate::wspack::Result;
use format::NONE;
use format::life::{Life, Page, named};
use format::voice::{Spoken, write};
use std::collections::HashSet;

/// `recording`: the Ogg file of that name, if there is one. Also says what is in it.
pub fn voice(life: &[u8], recording: impl Fn(&str) -> Option<Vec<u8>>) -> Result<(Vec<u8>, String)> {
    let (life, _) = Life::read(life).map_err(|e| e.to_string())?;
    let mut lists = [Vec::new(), Vec::new()];
    let (mut had, mut silent) = (HashSet::new(), Vec::new());
    for (own, first) in in_order(&life) {
        let name = life.word(own.sound);
        if name.is_empty() || !had.insert(name) {
            continue;
        }
        // It becomes the name of a file.
        if !name.bytes().all(|b| b.is_ascii_alphanumeric() || b"_-".contains(&b)) {
            return Err(format!("a recording can't be called {name}: letters, digits, _ and - only"));
        }
        match recording(name) {
            Some(file) => {
                let said = unpack(name, &file).map_err(|e| format!("the recording {name}: {e}"))?;
                lists[usize::from(!first)].push(said);
            }
            None => silent.push(name),
        }
    }
    let [first, others] = &lists;
    if first.is_empty() && others.is_empty() {
        return Err("no page of a talk has a recording there".into());
    }
    let file = write(first, others).map_err(|e| e.to_string())?;
    let bytes = |l: &[Spoken]| l.iter().flat_map(|s| &s.packets).map(Vec::len).sum::<usize>();
    let seconds = lists.iter().flatten().map(|s| f64::from(s.samples)).sum::<f64>() / f64::from(format::voice::RATE);
    let mut said = format!(
        "{} first lines of {} bytes and {} others of {}, {seconds:.0} s; {} bytes",
        first.len(),
        bytes(first),
        others.len(),
        bytes(others),
        file.len()
    );
    if !silent.is_empty() {
        said += &format!("\nwithout a recording, so they stay text: {}", silent.join(", "));
    }
    Ok((file, said))
}

/// Every page, and whether the first talk of a visit can begin with it: first those that can, then the others, by actor.
fn in_order(life: &Life) -> Vec<(&Page, bool)> {
    let (mut first, mut others) = (Vec::new(), Vec::new());
    for a in life.actors.iter().filter(|a| a.talk != NONE) {
        let t = &life.talks[a.talk as usize];
        let own = &life.pages[t.first_page as usize..][..t.pages as usize];
        let conditions = |p: &Page| &life.conditions[p.first_condition as usize..][..p.conditions as usize];
        // Nobody was spoken to before: each page that opens a visit counts that from 0.
        let never = |p: &Page| conditions(p).iter().any(|c| c.fact == named("times") && !c.holds(0.0));
        let always = |p: &Page| conditions(p).iter().all(|c| c.fact == named("times"));
        // A talk begins with the first page whose conditions hold, so none after the first that surely does.
        let last = own.iter().position(|p| !never(p) && always(p)).unwrap_or(own.len());
        for (i, p) in own.iter().enumerate() {
            if i <= last && !never(p) { first.push((p, true)) } else { others.push((p, false)) }
        }
    }
    first.append(&mut others);
    first
}

/// The packets of an Ogg Opus file: RFC 7845.
fn unpack(name: &str, file: &[u8]) -> Result<Spoken> {
    let (mut packets, mut open): (Vec<Vec<u8>>, Vec<u8>) = Default::default();
    let (mut left, mut end) = (file, 0u64);
    while !left.is_empty() {
        let head = left.get(..27).filter(|h| h.starts_with(b"OggS")).ok_or("it isn't an Ogg file")?;
        let sizes = left.get(27..27 + head[26] as usize).ok_or("it ends too early")?;
        let mut at = 27 + sizes.len();
        for &size in sizes {
            open.extend(left.get(at..at + size as usize).ok_or("it ends too early")?);
            at += size as usize;
            // A piece of 255 bytes goes on in the next.
            if size < 255 {
                packets.push(std::mem::take(&mut open));
            }
        }
        // On a page where no packet ends it is -1.
        let until = u64::from_le_bytes(std::array::from_fn(|i| head[6 + i]));
        end = if until == u64::MAX { end } else { until };
        left = &left[at..];
    }
    if packets.len() < 3 || !packets[0].starts_with(b"OpusHead") || packets[0].len() < 19 {
        return Err("it isn't Opus".into());
    }
    if packets[0][9] != 1 {
        return Err(format!("it has {} channels and may have one", packets[0][9]));
    }
    let lead = u32::from(u16::from_le_bytes([packets[0][10], packets[0][11]]));
    let samples = end.checked_sub(lead.into()).and_then(|n| u32::try_from(n).ok()).filter(|&n| n > 0);
    // The first two say what it is, and who made it.
    let packets = packets.split_off(2);
    Ok(Spoken { name: name.into(), lead, samples: samples.ok_or("nothing is in it")?, packets })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn page(end: u64, packets: &[&[u8]]) -> Vec<u8> {
        let mut sizes = Vec::new();
        for p in packets {
            sizes.extend(std::iter::repeat_n(255u8, p.len() / 255));
            sizes.push((p.len() % 255) as u8);
        }
        let mut out = b"OggS\0\0".to_vec();
        out.extend(end.to_le_bytes());
        out.extend([0; 12]);
        out.push(sizes.len() as u8);
        out.extend(sizes);
        out.extend(packets.concat());
        out
    }
    fn ogg(channels: u8, packets: &[&[u8]]) -> Vec<u8> {
        let mut head = b"OpusHead\x01".to_vec();
        head.push(channels);
        head.extend(312u16.to_le_bytes());
        head.extend([0; 7]);
        [page(0, &[&head]), page(0, &[b"OpusTags"]), page(312 + 960, packets)].concat()
    }

    #[test]
    fn only_what_can_open_a_visit_is_first() {
        use format::life::{Actor, Condition, Talk, is};
        let turn = |value| Condition { fact: named("times"), is: is::EQUAL, value, of: 3 };
        let late = Condition { fact: named("hour"), is: is::MORE, value: 18.0, of: 0 };
        let page = |n, first_condition, conditions| Page { sound: [n, 1], first_condition, conditions, ..Default::default() };
        let life = Life {
            actors: vec![Actor { talk: 0, ..Default::default() }],
            talks: vec![Talk { pages: 6, ..Default::default() }],
            // Second in turn, in the evening, second in turn and in the evening, first in turn, third, and one that only follows.
            pages: vec![page(0, 1, 1), page(1, 3, 1), page(2, 3, 2), page(3, 0, 1), page(4, 2, 1), page(5, 0, 0)],
            conditions: vec![turn(0.0), turn(1.0), turn(2.0), late, turn(1.0)],
            ..Default::default()
        };
        let said: Vec<_> = in_order(&life).iter().map(|&(p, first)| (p.sound[0], first)).collect();
        assert_eq!(said, [(1, true), (3, true), (0, false), (2, false), (4, false), (5, false)]);
    }
    #[test]
    fn packets_come_out_as_they_went_in() {
        let long = vec![7u8; 600];
        let even = vec![9u8; 510];
        let s = unpack("a", &ogg(1, &[b"one", &long, &even])).unwrap();
        assert_eq!((s.lead, s.samples), (312, 960));
        assert_eq!(s.packets, [b"one".to_vec(), long, even]);
    }
    #[test]
    fn what_is_no_recording_is_refused() {
        assert!(unpack("a", b"ID3 something else, long enough for a head").is_err());
        assert!(unpack("a", &ogg(2, &[b"one"])).is_err());
        let whole = ogg(1, &[b"one"]);
        assert!(unpack("a", &whole[..whole.len() - 1]).is_err());
    }
}
