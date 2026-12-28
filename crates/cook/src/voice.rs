//! `cook voice`: the `.wsvoice` beside a `.wslife`, from a folder of recordings. Each is an Ogg Opus file of one channel,
//! named as a page of a talk calls it. Those of whoever calls out (`world.folk`) are named behind them.

use crate::wspack::Result;
use format::NONE;
use format::life::Life;
use format::voice::{Spoken, Voices, write};
use std::collections::HashSet;

/// `recording`: the Ogg file of that name, if there is one. Also says what is in it.
pub fn voice(life: &[u8], calls: &[String], recording: impl Fn(&str) -> Option<Vec<u8>>) -> Result<(Vec<u8>, String)> {
    let (life, _) = Life::read(life).map_err(|e| e.to_string())?;
    let mut all = Vec::new();
    let (mut had, mut silent) = (HashSet::new(), Vec::new());
    // By person, and what each of them says in its order.
    let talks = life.actors.iter().filter(|a| a.talk != NONE).map(|a| &life.talks[a.talk as usize]);
    let pages = talks.flat_map(|t| &life.pages[t.first_page as usize..][..t.pages as usize]);
    for name in pages.map(|p| life.word(p.sound)).chain(calls.iter().map(String::as_str)) {
        if name.is_empty() || !had.insert(name) {
            continue;
        }
        // It becomes the name of a file.
        if !name.bytes().all(|b| b.is_ascii_alphanumeric() || b"_-".contains(&b)) {
            return Err(format!("a recording can't be called {name}: letters, digits, _ and - only"));
        }
        match recording(name) {
            Some(file) => {
                all.push(unpack(name, &file).map_err(|e| format!("the recording {name}: {e}"))?);
            }
            None => silent.push(name),
        }
    }
    if all.is_empty() {
        return Err("no page of a talk has a recording there".into());
    }
    let file = write(&all).map_err(|e| e.to_string())?;
    let head = Voices::head(&file).map_err(|e| e.to_string())?;
    let longest = all.iter().map(|s| s.packets.iter().map(Vec::len).sum::<usize>()).max().unwrap_or(0);
    let seconds = all.iter().map(|s| f64::from(s.samples)).sum::<f64>() / f64::from(format::voice::RATE);
    let mut said = format!(
        "{} lines, {seconds:.0} s, {} bytes: the head has {head}, and the largest line {longest}",
        all.len(),
        file.len()
    );
    if !silent.is_empty() {
        said += &format!("\nwithout a recording, so they stay text: {}", silent.join(", "));
    }
    Ok((file, said))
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
