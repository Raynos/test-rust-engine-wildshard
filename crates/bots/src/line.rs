//! What a bot says to the server and hears from it, over any wire: the messages of a page. And a wire that needs no
//! network, for a page that has the server in itself.

use client::people::{Me, People, Said};
use net::{Ask, Called, Hello, IsBot, Mine, Name, VERSION};
use server::wire::{Gone, Wire};
use std::collections::VecDeque;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

/// No message to a page is longer.
pub const ROOM: usize = if net::News::MOST_BYTES > net::Things::MOST_BYTES {
    net::News::MOST_BYTES
} else {
    net::Things::MOST_BYTES
};
/// Messages that wait on a pipe before it is no longer free.
const WAITING: usize = 4;

const NAMES: [&str; 24] = [
    "Ada", "Birch", "Clover", "Dune", "Ember", "Fern", "Gale", "Hazel", "Iris", "Juniper", "Kelp",
    "Linden", "Moss", "Nettle", "Onyx", "Pebble", "Quill", "Reed", "Sorrel", "Thistle", "Umber",
    "Vesper", "Willow", "Yarrow",
];

/// The name of a bot without the word that says it is one.
pub fn name(number: usize) -> String {
    let again = match number / NAMES.len() {
        0 => String::new(),
        n => format!(" {}", n + 1),
    };
    format!("{}{again}", NAMES[number % NAMES.len()])
}

/// Its side of the talk.
pub struct Talk {
    number: usize,
    /// What it says before anything else, one after the other.
    first: VecDeque<Vec<u8>>,
    asks_at: f64,
    asked: u32,
    pub people: People,
}

fn gone(_: Gone) -> String {
    "it has ended".into()
}

impl Talk {
    /// `began`: milliseconds since 1970 at the time 0 of all that follows.
    pub fn new(number: usize, began: f64) -> Talk {
        let mut people = People::default();
        people.began = began;
        Talk {
            number,
            first: VecDeque::new(),
            asks_at: 0.0,
            asked: 0,
            people,
        }
    }

    /// A new wire. Without the server's key it has no name.
    pub fn begin(&mut self, now: f64, key: Option<[u8; 16]>) {
        (self.asked, self.asks_at) = (0, now);
        self.first = VecDeque::from([Hello { version: VERSION }.write().to_vec()]);
        let name = Name::of(&format!("Bot {}", name(self.number)));
        if let (Some(key), Some(name)) = (key, name) {
            let mut b = [0; Called::MOST_BYTES];
            let len = Called { name }.write(&mut b);
            self.first
                .extend([IsBot { key }.write().to_vec(), b[..len].to_vec()]);
        }
    }

    /// Hears what has come. An error: the wire is lost.
    pub fn hear(&mut self, wire: &mut dyn Wire, now: f64, cell: [i32; 2]) -> Result<(), String> {
        let mut said = [0; ROOM];
        while let Some(len) = wire.hear(&mut said).map_err(gone)? {
            if self.people.hear(&said[..len], now, cell) == Said::OtherVersion {
                return Err("the server speaks another version".into());
            }
        }
        while !self.first.is_empty() && wire.is_free().map_err(gone)? {
            let word = self.first.pop_front().unwrap_or_default();
            send(wire, &word)?;
        }
        if now >= self.asks_at && self.first.is_empty() && wire.is_free().map_err(gone)? {
            self.asked += 1;
            // Not in step with the server, or each answer would wait equally long there.
            let aside = f64::from(self.asked * 17 % 50);
            self.asks_at = now + if self.asked < 10 { 100.0 } else { 1000.0 } + aside;
            let sent = now + self.people.began;
            send(wire, &Ask { sent }.write())?;
        }
        Ok(())
    }

    pub fn say(&mut self, wire: &mut dyn Wire, now: f64, me: &Me) -> Result<(), String> {
        if !self.first.is_empty() || !wire.is_free().map_err(gone)? {
            return Ok(());
        }
        let mut b = [0; Mine::MOST_BYTES];
        let len = self.people.say(me, now, &mut b);
        send(wire, &b[..len])
    }
}

fn send(wire: &mut dyn Wire, word: &[u8]) -> Result<(), String> {
    let mut write = |to: &mut [u8]| {
        to[..word.len()].copy_from_slice(word);
        word.len()
    };
    wire.send(&mut write).map_err(gone)
}

#[derive(Default)]
struct Way {
    waits: VecDeque<Vec<u8>>,
    /// Those that were read, to be filled again.
    empty: Vec<Vec<u8>>,
    is_closed: bool,
}

/// One end of a wire within a program. When either is dropped, the other hears that it is gone.
pub struct Pipe {
    from: Arc<Mutex<Way>>,
    to: Arc<Mutex<Way>>,
}

fn open(way: &Mutex<Way>) -> MutexGuard<'_, Way> {
    way.lock().unwrap_or_else(PoisonError::into_inner)
}

impl Pipe {
    pub fn pair() -> (Pipe, Pipe) {
        let [a, b] = [(); 2].map(|()| Arc::new(Mutex::new(Way::default())));
        let other = Pipe {
            from: b.clone(),
            to: a.clone(),
        };
        (Pipe { from: a, to: b }, other)
    }
}

impl Drop for Pipe {
    fn drop(&mut self) {
        open(&self.from).is_closed = true;
        open(&self.to).is_closed = true;
    }
}

impl Wire for Pipe {
    fn hear(&mut self, into: &mut [u8]) -> Result<Option<usize>, Gone> {
        let mut way = open(&self.from);
        let Some(mut word) = way.waits.pop_front() else {
            return if way.is_closed { Err(Gone) } else { Ok(None) };
        };
        let len = word.len();
        into.get_mut(..len).ok_or(Gone)?.copy_from_slice(&word);
        word.clear();
        way.empty.push(word);
        Ok(Some(len))
    }

    fn is_free(&mut self) -> Result<bool, Gone> {
        let way = open(&self.to);
        if way.is_closed {
            return Err(Gone);
        }
        Ok(way.waits.len() < WAITING)
    }

    fn send(&mut self, write: &mut dyn FnMut(&mut [u8]) -> usize) -> Result<(), Gone> {
        let mut way = open(&self.to);
        if way.is_closed {
            return Err(Gone);
        }
        let mut word = way.empty.pop().unwrap_or_default();
        word.resize(ROOM, 0);
        let len = write(&mut word);
        word.truncate(len);
        way.waits.push_back(word);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_pipe_carries_whole_messages_both_ways_until_one_end_is_gone() {
        let (mut a, mut b) = Pipe::pair();
        let mut to = [0; ROOM];
        assert_eq!(b.hear(&mut to), Ok(None));
        for word in [&b"one"[..], b"two and more"] {
            send(&mut a, word).unwrap();
        }
        send(&mut b, b"back").unwrap();
        assert_eq!(b.hear(&mut to), Ok(Some(3)));
        assert_eq!(b.hear(&mut to), Ok(Some(12)));
        assert_eq!(&to[..12], b"two and more");
        assert_eq!(a.hear(&mut to), Ok(Some(4)));
        while a.is_free() == Ok(true) {
            send(&mut a, b"more").unwrap();
        }
        assert_eq!(open(&a.to).waits.len(), WAITING);
        // What was said before the end is still heard.
        drop(a);
        for _ in 0..WAITING {
            assert_eq!(b.hear(&mut to), Ok(Some(4)));
        }
        assert_eq!(b.hear(&mut to), Err(Gone));
        assert_eq!(b.is_free(), Err(Gone));
    }

    #[test]
    fn names_are_never_the_same() {
        let all: std::collections::HashSet<String> = (0..60).map(name).collect();
        assert_eq!(all.len(), 60);
        assert!((0..60).all(|n| Name::of(&format!("Bot {}", name(n))).is_some()));
    }
}
