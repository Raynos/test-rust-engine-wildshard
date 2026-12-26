//! Others who fly here too, from a server on this computer or the one that the app was built for: what
//! `web/live.js` is for the page. The engine starts it by that name, and both write into memory that they share
//! (`crates/client/src/live.rs`).

use std::cell::Cell;
use std::io::{self, Read, Write};
use std::net::TcpStream;
use std::os::fd::AsRawFd;
use std::sync::OnceLock;
use std::time::Duration;

use client::native::Why;
use server::wire::{Gone, WebSocket, Wire};

use crate::far::Far;
use stand::{Atomics, Float64Array, Int32Array, JsCast, JsValue, Reflect, Uint8Array, now_ms};

const CAME: u32 = 0;
pub const SAID: u32 = 1;
const STOP: u32 = 2;
pub const CALLED: u32 = 3;
const NOBODY: u32 = 6;
const WHY: u32 = 7;
/// What the server says at the end if it can't take this program, what the engine calls that, and after how many
/// milliseconds it is asked again.
const REFUSED: [(Why, i32, f64); 2] =
    [(Why::OTHER_RELEASE, 1, 300_000.0), (Why::FULL, 2, 60_000.0)];
/// Milliseconds without a word after which a line counts as lost. The server says something twice a second.
const SILENT: f64 = 5000.0;
/// Without a new picture nothing is said, but this often a word tells that we are still here.
const STILL_HERE: f64 = 1000.0;
/// Before the next try after a line was lost, at first and at most.
const WAITS: [f64; 2] = [1000.0, 30_000.0];

/// The first own word on a line may be from before the last one was lost, and so may the one after it:
/// for so long only what is newer goes out as a place.
const FRESH: f64 = 1000.0;
/// `first`: how many own words there were when the server said its first one here. `since`: how long the line
/// is open, in milliseconds.
fn is_fresh(first: Option<i32>, word: i32, since: f64) -> bool {
    since >= FRESH || first.is_some_and(|f| word.wrapping_sub(f) >= 2)
}

/// Where a server may be.
#[derive(Clone, Debug, PartialEq)]
pub enum Server {
    /// At this port of this computer.
    Here(u16),
    /// `wss://<name>/live`
    Far(String),
}
impl Server {
    /// The one that the app was built for, as a page is: PEOPLE_SERVER, which `crates/client/build.rs` checks.
    pub fn built_in() -> Option<Server> {
        let far = option_env!("PEOPLE_SERVER").filter(|s| !s.is_empty());
        far.map(|s| Server::Far(s.into()))
    }
}
static SERVER: OnceLock<Server> = OnceLock::new();

/// Before the engine starts: there may be a server.
pub fn use_server(at: Server) {
    let _ = SERVER.set(at);
    stand::use_script("./live.js", |shared| {
        Box::pin(async move { Line::of(&shared).keep() })
    });
}

/// The memory that the engine and this side share.
pub struct Line {
    counters: Int32Array,
    times: Float64Array,
    lengths: Int32Array,
    mine: Uint8Array,
    news: Uint8Array,
    /// The message with one's own name, its length in front.
    name: Uint8Array,
    /// Bytes for one message.
    pub place: u32,
    /// Bytes for one own state, with its length in front.
    say: u32,
    ask: u8,
    tick: f64,
    pub hello: Vec<u8>,
    seed: Cell<u32>,
    /// The server's number for why it ended the last line, or 0.
    ended: Cell<u16>,
}

impl Line {
    pub fn of(shared: &JsValue) -> Line {
        let get = |name: &str| Reflect::get(shared, &name.into()).unwrap_or_default();
        let number = |name| get(name).as_f64().unwrap_or(0.0);
        let mine: Uint8Array = get("mine").unchecked_into();
        Line {
            counters: get("counters").unchecked_into(),
            times: get("times").unchecked_into(),
            lengths: get("lengths").unchecked_into(),
            news: get("news").unchecked_into(),
            name: get("name").unchecked_into(),
            place: number("place") as u32,
            say: mine.length() / (number("says") as u32).max(1),
            mine,
            ask: number("ask") as u8,
            tick: number("tick"),
            hello: get("hello").unchecked_into::<Uint8Array>().to_vec(),
            seed: Cell::new(std::process::id() | 1),
            ended: Cell::new(0),
        }
    }
    pub fn count(&self, which: u32) -> i32 {
        Atomics::load(&self.counters, which).unwrap_or(0)
    }
    pub fn set(&self, which: u32, to: i32) {
        let _ = Atomics::store(&self.counters, which, to);
    }
    pub fn is_over(&self) -> bool {
        self.count(STOP) != 0
    }
    /// From 0 to 1. Nobody asks in step with the server, or each would wait equally long there.
    fn chance(&self) -> f64 {
        let mut x = self.seed.get();
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        self.seed.set(x);
        f64::from(x) / f64::from(u32::MAX)
    }

    /// Keeps a line open for as long as the program runs.
    fn keep(&self) {
        let mut waits = WAITS[0];
        while !self.is_over() {
            let heard = self.count(CAME);
            let _ = match SERVER.get() {
                Some(Server::Here(port)) => join(*port).map(|mut l| self.talk(&mut l)).ok(),
                Some(Server::Far(name)) => Far::new(name).map(|mut l| self.talk(&mut l)),
                None => None,
            };
            if self.count(CAME) != heard {
                waits = WAITS[0];
            }
            let ended = self.ended.take();
            let refused = REFUSED.iter().find(|r| r.0.code == ended);
            if let Some((_, why, _)) = refused {
                self.set(WHY, *why);
                self.set(NOBODY, 1);
            }
            let pause = refused.map_or(waits, |r| r.2) * (0.75 + self.chance() / 2.0);
            std::thread::sleep(Duration::from_millis(pause as u64));
            waits = (waits * 2.0).min(WAITS[1]);
        }
    }

    /// Until the line is lost.
    fn talk(&self, line: &mut dyn End) -> Result<(), Gone> {
        send(line, &self.hello)?;
        let mut said = vec![0; self.place as usize];
        let (mut heard, mut asks_at, mut asked) = (now_ms(), 0.0, 0);
        let (mut says_at, mut last, mut last_at) = (0.0, self.count(SAID), 0.0);
        let (mut first, opened) = (None, heard);
        // Here nobody knows the name yet.
        let mut called = 0;
        while !self.is_over() {
            while let Some(len) = next(line, &mut said).map_err(|why| {
                self.ended.set(why);
                Gone
            })? {
                heard = now_ms();
                if first.is_none() {
                    first = Some(self.count(SAID));
                    self.set(WHY, 0);
                    self.set(NOBODY, 0);
                }
                self.put(&said[..len]);
            }
            let now = now_ms();
            if now - heard > SILENT {
                return Err(Gone);
            }
            if now >= asks_at {
                // What time is it? Often at first.
                let pause = if asked < 10 { 100.0 } else { 1000.0 };
                asks_at = now + pause + self.chance() * self.tick;
                asked += 1;
                if line.is_free()? {
                    send(line, &self.what_time())?;
                }
            }
            if now >= says_at {
                says_at = now + self.tick;
                // Before any place, so that whoever sees somebody come soon reads who it is.
                let names = self.count(CALLED);
                if names != called && line.is_free()? {
                    called = names;
                    send(line, &self.own_name())?;
                }
                let n = self.count(SAID);
                // What doesn't get away now is old when it does.
                let is_due = n != last || now - last_at > STILL_HERE;
                if n != 0 && is_due && is_fresh(first, n, now - opened) && line.is_free()? {
                    (last, last_at) = (n, now);
                    let own = self.own(n);
                    send(line, &own)?;
                }
            }
            let _ = line.is_free()?; // what is left of the last message goes on its way
            line.wait(asks_at.min(says_at) - now_ms());
        }
        Ok(())
    }

    /// A message has come.
    pub fn put(&self, said: &[u8]) {
        let n = self.count(CAME);
        let place = n as u32 % self.times.length();
        let (at, len) = (place * self.place, said.len() as u32);
        self.news.subarray(at, at + len).copy_from(said);
        self.lengths.set_index(place, len as i32);
        self.times.set_index(place, stand::unix_ms());
        let _ = Atomics::store(&self.counters, CAME, n.wrapping_add(1));
    }

    /// The message that asks for the other side's time.
    pub fn what_time(&self) -> [u8; 9] {
        let mut ask = [self.ask; 9];
        ask[1..].copy_from_slice(&stand::unix_ms().to_le_bytes());
        ask
    }
    /// The message with one's own name.
    pub fn own_name(&self) -> Vec<u8> {
        let len = u32::from(self.name.get_index(0)).min(self.name.length() - 1);
        self.name.subarray(1, 1 + len).to_vec()
    }
    /// The player's own state with this number.
    pub fn own(&self, n: i32) -> Vec<u8> {
        let from = n as u32 % (self.mine.length() / self.say) * self.say + 1;
        let len = u32::from(self.mine.get_index(from - 1)).min(self.say - 1);
        self.mine.subarray(from, from + len).to_vec()
    }
}

/// Our end of a line.
trait End: Wire {
    /// Until something comes, or so many milliseconds.
    fn wait(&mut self, ms: f64);
}
impl End for Far {
    fn wait(&mut self, ms: f64) {
        self.wait(ms);
    }
}
struct Near(WebSocket, TcpStream);
impl Wire for Near {
    fn hear(&mut self, into: &mut [u8]) -> Result<Option<usize>, Gone> {
        self.0.hear(into)
    }
    fn is_free(&mut self) -> Result<bool, Gone> {
        self.0.is_free()
    }
    fn send(&mut self, write: &mut dyn FnMut(&mut [u8]) -> usize) -> Result<(), Gone> {
        self.0.send(write)
    }
}
impl End for Near {
    fn wait(&mut self, ms: f64) {
        let mut one = libc::pollfd {
            fd: self.1.as_raw_fd(),
            events: libc::POLLIN,
            revents: 0,
        };
        // SAFETY: one entry, which lives until the call is over.
        unsafe { libc::poll(&mut one, 1, ms.clamp(1.0, 100.0).ceil() as i32) };
    }
}

/// The next message. At the end of the line the number that the server gave for it, or 0.
fn next<W: Wire + ?Sized>(wire: &mut W, into: &mut [u8]) -> Result<Option<usize>, u16> {
    into[..2].fill(0);
    // The last word is put there like any other, just before `hear` says that it is over.
    let heard = wire.hear(into);
    heard.map_err(|Gone| u16::from_be_bytes([into[0], into[1]]))
}

fn send<W: Wire + ?Sized>(wire: &mut W, all: &[u8]) -> Result<(), Gone> {
    wire.send(&mut |to| {
        to[..all.len()].copy_from_slice(all);
        all.len()
    })
}

fn join(port: u16) -> io::Result<Near> {
    let mut s = TcpStream::connect(("127.0.0.1", port))?;
    s.set_read_timeout(Some(Duration::from_secs(5)))?;
    write!(
        s,
        "GET /live HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nOrigin: http://127.0.0.1:{port}\r\nUpgrade: websocket\r\n\
         Connection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n"
    )?;
    // Byte by byte: what comes after the answer's head is a message already.
    let (mut head, mut b) = (Vec::new(), [0]);
    while !head.ends_with(b"\r\n\r\n") && head.len() < 4096 {
        s.read_exact(&mut b)?;
        head.push(b[0]);
    }
    if !head.starts_with(b"HTTP/1.1 101") {
        return Err(io::ErrorKind::ConnectionRefused.into());
    }
    let same = s.try_clone()?;
    Ok(Near(WebSocket::new(s, true)?, same))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn one_hears_why_the_server_lets_nobody_in() {
        let door = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        for last in [Some(Why::OTHER_RELEASE), Some(Why::FULL), None] {
            let page = TcpStream::connect(door.local_addr().unwrap()).unwrap();
            let mut page = WebSocket::new(page, true).unwrap();
            let mut room = WebSocket::new(door.accept().unwrap().0, false).unwrap();
            send(&mut room, &[7; 9]).unwrap();
            if let Some(why) = last {
                room.end(why);
            }
            drop(room);
            let (mut said, mut messages) = ([0; 512], 0);
            let ended = loop {
                match next(&mut page, &mut said) {
                    Ok(Some(9)) => messages += 1,
                    Ok(_) => std::thread::sleep(Duration::from_millis(1)),
                    Err(why) => break why,
                }
            };
            assert_eq!((messages, ended), (1, last.map_or(0, |w| w.code)));
        }
    }

    #[test]
    fn an_old_word_is_no_place_on_a_new_line() {
        // The server hasn't said anything yet, or only just.
        assert!(!is_fresh(None, 7, 10.0));
        assert!(!is_fresh(Some(7), 7, 10.0) && !is_fresh(Some(7), 8, 10.0));
        assert!(is_fresh(Some(7), 9, 10.0));
        // Who stands still says the same word again.
        assert!(is_fresh(Some(7), 7, FRESH) && is_fresh(None, 7, FRESH));
        // The numbers go round.
        assert!(is_fresh(Some(i32::MAX), i32::MIN + 1, 10.0));
    }
}
