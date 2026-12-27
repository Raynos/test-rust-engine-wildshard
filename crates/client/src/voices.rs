//! What somebody says aloud. `name.wsvoice` comes behind the zone's `name.wslife`: first its head, and then line by line,
//! in the order of `Actors::wants`. Nobody can be spoken to before the line is here that they would begin with. The page
//! gets each line's packets before it is wanted: when one could press E at somebody, and while the line before it is
//! said. The page makes sound of them, or leaves it.

use format::voice::Voices as Head;

use crate::cast::{Inbox, later};
use crate::hero::fetch_part;

/// Bytes of the first request: the head of any zone so far, and a line or two.
const BEGINS: u64 = 64 << 10;
/// So many lines are on their way at once.
const AT_ONCE: usize = 3;
/// Pictures between two looks for what else is wanted, while nothing was.
const RESTS: u8 = 8;

/// A line on its way to the page.
#[derive(Debug, PartialEq)]
pub struct Line {
    pub name: String,
    pub lead: u32,
    pub samples: u32,
    pub lengths: Vec<u16>,
    pub packets: Vec<u8>,
}

enum Stage {
    /// The head, and the beginning of the file as far as it came with it.
    Comes(Inbox<(Head, Vec<u8>)>),
    Here(Head, Vec<Kept>),
    Gone,
}
/// Where a line is.
enum Kept {
    There,
    Asked,
    Here(Vec<u8>),
    /// The page has it.
    Sent,
    /// It can't be had, so it is only text.
    Lost,
}

pub struct Voices {
    url: String,
    stage: Stage,
    ways: [Option<(usize, Inbox<Vec<u8>>)>; AT_ONCE],
    came: u32,
    rests: u8,
}

async fn begin(url: String) -> Result<(Head, Vec<u8>), String> {
    let text = |e: format::Error| e.to_string();
    let mut file = fetch_part(&url, 0..BEGINS).await?;
    let head = Head::head(&file).map_err(text)?;
    let has = file.len() as u64;
    if has < head {
        file.extend(fetch_part(&url, has..head).await?);
    }
    Ok((Head::read(&file).map_err(text)?, file))
}

impl Voices {
    pub fn new(url: String) -> Self {
        let stage = Stage::Comes(later(begin(url.clone())));
        Self { url, stage, ways: Default::default(), came: 0, rests: 0 }
    }
    /// Before each picture. Returns what went wrong, once: then that much of it is only text.
    pub fn come(&mut self) -> Option<String> {
        let mut wrong = None;
        if let Stage::Comes(inbox) = &self.stage {
            let came = inbox.borrow_mut().take()?;
            self.came += 1;
            self.stage = match came {
                Ok((head, file)) => {
                    let kept = |n| {
                        let at = head.place(n);
                        let own = file.get(at.start as usize..at.end as usize);
                        own.filter(|own| head.check(n, own).is_ok()).map_or(Kept::There, |own| Kept::Here(own.to_vec()))
                    };
                    let all = (0..head.lines().len()).map(kept).collect();
                    Stage::Here(head, all)
                }
                Err(why) => {
                    wrong = Some(format!("no voices are here: {why}"));
                    Stage::Gone
                }
            };
        }
        let Stage::Here(head, all) = &mut self.stage else {
            return wrong;
        };
        for way in &mut self.ways {
            let Some((n, came)) = way.as_ref().and_then(|(n, inbox)| Some((*n, inbox.borrow_mut().take()?))) else {
                continue;
            };
            let good = came.and_then(|own| head.check(n, &own).map(|()| own).map_err(|e| e.to_string()));
            all[n] = match good {
                Ok(own) => Kept::Here(own),
                Err(why) => {
                    wrong = Some(format!("a voice isn't here: {why}"));
                    Kept::Lost
                }
            };
            *way = None;
            self.came += 1;
        }
        wrong
    }
    /// Before each picture: whether to look for another line to ask for.
    pub fn is_free(&mut self) -> bool {
        self.rests = self.rests.saturating_sub(1);
        let is_free = self.rests == 0 && matches!(self.stage, Stage::Here(..)) && self.ways.iter().any(Option::is_none);
        if is_free {
            self.rests = RESTS;
        }
        is_free
    }
    /// That line will be wanted. False: no more can be asked for now.
    pub fn want(&mut self, sound: &str) -> bool {
        let (Stage::Here(head, all), Some(way)) = (&mut self.stage, self.ways.iter_mut().find(|w| w.is_none())) else {
            return false;
        };
        if let Some(n) = head.find(sound).filter(|&n| matches!(all[n], Kept::There)) {
            let (url, part) = (self.url.clone(), head.place(n));
            *way = Some((n, later(async move { fetch_part(&url, part).await })));
            all[n] = Kept::Asked;
            self.rests = 1;
        }
        true
    }
    /// Whether it can be said: its voice is here, or it has none.
    pub fn can_say(&self, sound: &str) -> bool {
        match &self.stage {
            Stage::Comes(_) => sound.is_empty(),
            Stage::Here(head, all) => head.find(sound).is_none_or(|n| !matches!(all[n], Kept::There | Kept::Asked)),
            Stage::Gone => true,
        }
    }
    /// Changes when more is here.
    pub fn came(&self) -> u32 {
        self.came
    }
    /// That line, if it is here and the page hasn't got it.
    pub fn line(&mut self, name: &str) -> Option<Line> {
        let Stage::Here(head, all) = &mut self.stage else {
            return None;
        };
        let n = head.find(name)?;
        let kept = all[n].take()?;
        let l = &head.lines()[n];
        Some(Line {
            name: name.to_owned(),
            lead: l.lead,
            samples: l.samples,
            lengths: head.lengths(n).to_vec(),
            packets: kept,
        })
    }
}
impl Kept {
    /// Its packets go to the page. None: they aren't here.
    fn take(&mut self) -> Option<Vec<u8>> {
        let Self::Here(packets) = self else {
            return None;
        };
        let packets = std::mem::take(packets);
        *self = Self::Sent;
        Some(packets)
    }
}
