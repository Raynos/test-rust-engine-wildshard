//! What somebody says aloud. `name.wsvoice` comes behind the zone's `name.wslife`, everybody's first line with the first
//! request, and the page gets each line's packets before it is wanted: when one could press E at somebody, and while the
//! line before it is said. The page makes sound of them, or leaves it.

use std::ops::Range;

use format::voice::Voices as File;

use crate::cast::{Inbox, later};
use crate::hero::fetch_part;

/// Bytes of the first request. What a zone's first lines take beyond them comes with a second one.
const BEGINS: u64 = 512 << 10;
/// Seconds that somebody waits for their voice before they talk without it.
const WAITS: f32 = 2.0;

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
    /// The first lines, and what came of the others with them.
    First(Inbox<(File, Vec<u8>)>),
    Rest(File, Inbox<Vec<u8>>),
    Here(File),
    Gone,
}

pub struct Voices {
    url: String,
    stage: Stage,
    waited: f32,
    /// What the page has.
    sent: Vec<String>,
}

async fn begin(url: String) -> Result<(File, Vec<u8>), String> {
    let text = |e: format::Error| e.to_string();
    let mut file = fetch_part(&url, 0..BEGINS).await?;
    let front = File::front(&file).map_err(text)?;
    let has = file.len() as u64;
    if has < front {
        file.extend(fetch_part(&url, has..front).await?);
    }
    let lines = File::read(&file).map_err(text)?;
    let more = file.split_off((front as usize).min(file.len()));
    Ok((lines, more))
}
async fn rest(url: String, all: Range<u64>, mut has: Vec<u8>) -> Result<Vec<u8>, String> {
    let from = all.start + has.len() as u64;
    if from < all.end {
        has.extend(fetch_part(&url, from..all.end).await?);
    }
    Ok(has)
}

impl Voices {
    pub fn new(url: String) -> Self {
        let first = Stage::First(later(begin(url.clone())));
        Self { url, stage: first, waited: 0.0, sent: Vec::new() }
    }
    /// Before each picture. Returns what went wrong, once: then all of it is only text.
    pub fn come(&mut self, dt: f32) -> Option<String> {
        let next = match &mut self.stage {
            Stage::First(inbox) => {
                self.waited += dt;
                inbox.borrow_mut().take()?.map(|(file, has)| match file.rest() {
                    Some(all) => Stage::Rest(file, later(rest(self.url.clone(), all, has))),
                    None => Stage::Here(file),
                })
            }
            Stage::Rest(file, inbox) => inbox.borrow_mut().take()?.and_then(|bytes| {
                file.add(&bytes).map_err(|e| e.to_string())?;
                Ok(Stage::Here(std::mem::take(file)))
            }),
            Stage::Here(_) | Stage::Gone => return None,
        };
        match next {
            Ok(next) => {
                self.stage = next;
                None
            }
            Err(why) => {
                // The first lines may be here all the same.
                self.stage = match std::mem::replace(&mut self.stage, Stage::Gone) {
                    Stage::Rest(file, _) => Stage::Here(file),
                    _ => Stage::Gone,
                };
                Some(format!("not all voices are here: {why}"))
            }
        }
    }
    /// Nobody would be silent for want of a file that is still on its way.
    pub fn are_ready(&self) -> bool {
        self.waited >= WAITS || !matches!(self.stage, Stage::First(_))
    }
    /// Changes when more lines are here.
    pub fn stage(&self) -> u32 {
        match self.stage {
            Stage::First(_) => 0,
            Stage::Rest(..) => 1,
            _ => 2,
        }
    }
    /// That line, if it is here and the page hasn't got it.
    pub fn line(&mut self, name: &str) -> Option<Line> {
        let (Stage::Rest(file, _) | Stage::Here(file)) = &self.stage else {
            return None;
        };
        if self.sent.iter().any(|s| s == name) {
            return None;
        }
        let l = file.find(name)?;
        let mut line = Line {
            name: name.to_owned(),
            lead: l.lead,
            samples: l.samples,
            lengths: Vec::with_capacity(l.packets as usize),
            packets: Vec::with_capacity(l.bytes as usize),
        };
        for p in file.packets(l)? {
            line.lengths.push(p.len() as u16);
            line.packets.extend(p);
        }
        self.sent.push(line.name.clone());
        Some(line)
    }
}
