//! What somebody says aloud. `name.wsvoice` comes behind the zone's `name.wslife`: first its head, and then line by line,
//! in the order of `Actors::wants`. Nobody can be spoken to before the line is here that they would begin with. The page
//! gets each line's packets before it is wanted: when one could press E at somebody, and while the line before it is
//! said. The page makes sound of them, or leaves it. Whatever can't be had is asked for again and again, with pauses.

use format::voice::Voices as Head;

use crate::actors::Voice;
use crate::cast::{Inbox, later};
use crate::hero::fetch_part;
use crate::pause::after_break;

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
    pub lengths: Vec<u32>,
    pub packets: Vec<u8>,
}

enum Stage {
    /// The head, and the beginning of the file as far as it came with it.
    Comes(Inbox<Option<(Head, Vec<u8>)>>),
    /// It couldn't be had, and is asked for again after a pause.
    Rests,
    Here(Head, Vec<Own>),
}
struct Own {
    kept: Kept,
    /// How often the server has sent something else for it, and when it may be asked for again.
    wrong: usize,
    again: f64,
}
/// Where a line is.
enum Kept {
    There,
    Asked,
    Here(Vec<u8>),
    /// The page has it.
    Sent,
}

/// Which line is on its way, and where it comes in: None if the net has failed.
type Way = (usize, Inbox<Option<Vec<u8>>>);

pub struct Voices {
    url: String,
    stage: Stage,
    ways: [Option<Way>; AT_ONCE],
    came: u32,
    rests: u8,
    /// Seconds since it was made.
    now: f64,
    /// How often in a row the net has failed, and when it may be asked again.
    breaks: usize,
    again: f64,
    /// Somebody was told that the head isn't here.
    told: bool,
}

async fn begin(url: String) -> Result<Option<(Head, Vec<u8>)>, String> {
    let text = |e: format::Error| e.to_string();
    let Some(mut file) = fetch_part(&url, 0..BEGINS).await? else {
        return Ok(None);
    };
    let head = Head::head(&file).map_err(text)?;
    let has = file.len() as u64;
    if has < head {
        match fetch_part(&url, has..head).await? {
            Some(more) => file.extend(more),
            None => return Ok(None),
        }
    }
    Ok(Some((Head::read(&file).map_err(text)?, file)))
}

impl Voices {
    pub fn new(url: String) -> Self {
        let stage = Stage::Comes(later(begin(url.clone())));
        let (now, breaks, again) = (0.0, 0, 0.0);
        Self { url, stage, ways: Default::default(), came: 0, rests: 0, now, breaks, again, told: false }
    }
    /// The net failed. Lines that were on their way together fail together, and count once.
    fn broke(&mut self) {
        if self.now >= self.again {
            self.again = self.now + after_break(self.breaks, js_sys::Math::random());
            self.breaks += 1;
        }
    }
    /// Before each picture. Returns what went wrong, once: the net may fail, and nobody hears of that.
    pub fn come(&mut self, dt: f32) -> Option<String> {
        self.now += f64::from(dt);
        let mut wrong = None;
        let came = match &self.stage {
            Stage::Comes(inbox) => inbox.borrow_mut().take(),
            Stage::Rests if self.now >= self.again => {
                self.stage = Stage::Comes(later(begin(self.url.clone())));
                None
            }
            _ => None,
        };
        if let Some(came) = came {
            self.came += 1;
            self.stage = match came {
                Ok(Some((head, file))) => {
                    self.breaks = 0;
                    let own = |n| {
                        let at = head.place(n);
                        let own = file.get(at.start as usize..at.end as usize);
                        let good = own.filter(|own| head.check(n, own).is_ok());
                        Own { kept: good.map_or(Kept::There, |own| Kept::Here(own.to_vec())), wrong: 0, again: 0.0 }
                    };
                    let all = (0..head.lines().len()).map(own).collect();
                    Stage::Here(head, all)
                }
                came => {
                    self.broke();
                    if let Err(why) = came
                        && !std::mem::replace(&mut self.told, true)
                    {
                        wrong = Some(format!("no voices are here: {why}"));
                    }
                    Stage::Rests
                }
            };
        }
        for w in 0..AT_ONCE {
            let way = self.ways[w].as_ref();
            let Some((n, came)) = way.and_then(|(n, inbox)| Some((*n, inbox.borrow_mut().take()?))) else {
                continue;
            };
            self.ways[w] = None;
            self.came += 1;
            let Stage::Here(head, all) = &mut self.stage else {
                continue;
            };
            let own = &mut all[n];
            own.kept = Kept::There;
            let good = came.and_then(|c| match c {
                Some(c) => head.check(n, &c).map(|()| Some(c)).map_err(|e| e.to_string()),
                None => Ok(None),
            });
            match good {
                Ok(Some(c)) => {
                    own.kept = Kept::Here(c);
                    self.breaks = 0;
                }
                Ok(None) => self.broke(),
                Err(why) => {
                    if own.wrong == 0 {
                        wrong = Some(format!("a voice isn't here: {why}"));
                    }
                    own.again = self.now + after_break(own.wrong, js_sys::Math::random());
                    own.wrong += 1;
                }
            }
        }
        wrong
    }
    /// Before each picture: whether to look for another line to ask for.
    pub fn is_free(&mut self) -> bool {
        self.rests = self.rests.saturating_sub(1);
        let can = self.rests == 0 && self.now >= self.again;
        let is_free = can && matches!(self.stage, Stage::Here(..)) && self.ways.iter().any(Option::is_none);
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
        let now = self.now;
        let is_there = |own: &Own| matches!(own.kept, Kept::There) && now >= own.again;
        if let Some(n) = head.find(sound).filter(|&n| is_there(&all[n])) {
            let (url, part) = (self.url.clone(), head.place(n));
            *way = Some((n, later(async move { fetch_part(&url, part).await })));
            all[n].kept = Kept::Asked;
            self.rests = 1;
        }
        true
    }
    /// How it stands with that recording.
    pub fn voice(&self, sound: &str) -> Voice {
        let wrong = match &self.stage {
            _ if sound.is_empty() => return Voice::Ready,
            Stage::Comes(_) | Stage::Rests => 0,
            Stage::Here(head, all) => match head.find(sound).map(|n| &all[n]) {
                Some(Own { kept: Kept::There | Kept::Asked, wrong, .. }) => *wrong,
                _ => return Voice::Ready,
            },
        };
        match self.breaks + wrong {
            0 => Voice::Comes,
            _ => Voice::Fails,
        }
    }
    /// The page has that recording, or can get it now.
    pub fn has(&self, sound: &str) -> bool {
        let Stage::Here(head, all) = &self.stage else {
            return false;
        };
        head.find(sound).is_some_and(|n| matches!(all[n].kept, Kept::Here(_) | Kept::Sent))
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
        let kept = all[n].kept.take()?;
        let l = &head.lines()[n];
        Some(Line {
            name: name.to_owned(),
            lead: l.lead,
            samples: l.samples,
            lengths: head.lengths(n).iter().map(|&n| n.into()).collect(),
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
