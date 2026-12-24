//! How whole messages get from one side to the other. [`Wire`] is all that the room knows of it. [`WebSocket`]
//! is the one for now; another with messages that may get lost can take its place, since none depends on the
//! one before.

use net::Why;
use std::io::{ErrorKind, Read, Write};
use std::net::TcpStream;
use std::time::Instant;

use crate::door::Pass;

/// The other side went away, or said something that nobody understands.
#[derive(Debug, PartialEq)]
pub struct Gone;

/// Nothing here waits, and nothing takes more memory than at the start.
pub trait Wire: Send {
    /// The next whole message, if one is here. It is put in front in `into`, and its length returned.
    fn hear(&mut self, into: &mut [u8]) -> Result<Option<usize>, Gone>;
    /// Whether the last one has left. If not, the next would only wait behind it.
    fn is_free(&mut self) -> Result<bool, Gone>;
    /// Sends what `write` puts into a buffer and returns the length of. Only when it is free.
    fn send(&mut self, write: &mut dyn FnMut(&mut [u8]) -> usize) -> Result<(), Gone>;
    /// The last word, and why. Whoever gets it hangs up by themselves.
    fn end(&mut self, _why: Why) {}
}

/// The longest message that has its length in the second byte.
const SHORT: usize = 125;
/// No message is longer, either way.
const MOST: usize = net::News::MOST_BYTES;
/// In front of a message: two bytes, or four if it is long, and four more if it is masked.
const HEAD: usize = 4;
const MASK: usize = 4;
/// A page says about 22 messages a second. More than so many a second for long, and it is none of ours. So many at
/// once are what a line saves up that hung for some seconds.
const A_SECOND: f32 = 40.0;
const AT_ONCE: f32 = 200.0;

/// One side of a WebSocket after the handshake. Every message is binary and in one frame.
pub struct WebSocket {
    stream: TcpStream,
    /// We are the client. A client masks what it sends, and a server never does.
    is_page: bool,
    came: Box<[u8]>,
    came_len: usize,
    out: Box<[u8]>,
    /// From where to where in `out` something still has to go.
    rest: (usize, usize),
    /// Whoever pings gets this back: what it said, and how long that is.
    pong: Option<([u8; SHORT], usize)>,
    /// Messages that it may still say now, and when that was reckoned.
    left: (f32, Instant),
    /// Nothing goes out any more: the last word is said.
    is_over: bool,
    /// Goes when the line does.
    _keeps: Option<Pass>,
}

const BINARY: u8 = 2;
const CLOSE: u8 = 8;
const PING: u8 = 9;
const PONG: u8 = 10;

impl WebSocket {
    pub fn new(stream: TcpStream, is_page: bool) -> std::io::Result<Self> {
        stream.set_nonblocking(true)?;
        stream.set_nodelay(true)?;
        // A page says little, and hears much.
        let [came, out] = if is_page {
            [2 * MOST, SHORT]
        } else {
            [512, MOST]
        };
        let room = |n: usize| vec![0; HEAD + MASK + n].into_boxed_slice();
        Ok(Self {
            stream,
            is_page,
            came: room(came),
            came_len: 0,
            out: room(out),
            rest: (0, 0),
            pong: None,
            left: (AT_ONCE, Instant::now()),
            is_over: false,
            _keeps: None,
        })
    }

    /// Holds a pass for as long as the line lasts.
    pub fn keep(&mut self, pass: Option<Pass>) {
        self._keeps = pass;
    }

    /// One more message has come. Whether that is still in order.
    fn count(&mut self) -> bool {
        let now = Instant::now();
        let since = now.saturating_duration_since(self.left.1).as_secs_f32();
        let left = (self.left.0 + since * A_SECOND).min(AT_ONCE) - 1.0;
        self.left = (left.max(-1.0), now);
        self.is_page || left >= 0.0
    }

    /// Takes the first frame off what came: its kind and how long the message is, which is put into `into`.
    fn frame(&mut self, into: &mut [u8]) -> Result<Option<(u8, usize)>, Why> {
        let b = &self.came[..self.came_len];
        let [first, second, ..] = *b else {
            return Ok(None);
        };
        let (is_whole, kind) = (first & 0x80 != 0, first & 0x0f);
        let is_masked = second & 0x80 != 0;
        if !is_whole || first & 0x70 != 0 || is_masked == self.is_page {
            return Err(Why::NOT_OURS);
        }
        let (len, at) = match second & 0x7f {
            126 if b.len() < 4 => return Ok(None),
            126 => (usize::from(u16::from_be_bytes([b[2], b[3]])), 4),
            127 => return Err(Why::TOO_LARGE),
            n => (usize::from(n), 2),
        };
        if len > into.len() || HEAD + MASK + len > self.came.len() {
            return Err(Why::TOO_LARGE);
        }
        let from = at + if is_masked { MASK } else { 0 };
        let Some(said) = b.get(from..from + len) else {
            return Ok(None);
        };
        for (i, (to, said)) in into.iter_mut().zip(said).enumerate() {
            *to = said ^ if is_masked { b[at + i % MASK] } else { 0 };
        }
        self.came.copy_within(from + len..self.came_len, 0);
        self.came_len -= from + len;
        Ok(Some((kind, len)))
    }

    fn put(&mut self, kind: u8, write: &mut dyn FnMut(&mut [u8]) -> usize) {
        let mask = if self.is_page { MASK } else { 0 };
        let len = write(&mut self.out[HEAD + mask..]);
        let is_long = len > SHORT;
        let start = if is_long { 0 } else { 2 };
        let second = if is_long { 126 } else { len as u8 };
        self.out[start] = 0x80 | kind;
        self.out[start + 1] = second | if self.is_page { 0x80 } else { 0 };
        if is_long {
            self.out[2..4].copy_from_slice(&(len as u16).to_be_bytes());
        }
        // The mask only has to be there: between two programs of ours nobody can be fooled.
        self.out[HEAD..HEAD + mask].fill(0);
        self.rest = (start, HEAD + mask + len);
    }

    fn push(&mut self) -> Result<(), Gone> {
        while self.rest.0 < self.rest.1 {
            match self.stream.write(&self.out[self.rest.0..self.rest.1]) {
                Ok(0) => return Err(Gone),
                Ok(n) => self.rest.0 += n,
                Err(e) if e.kind() == ErrorKind::WouldBlock => return Ok(()),
                Err(e) if e.kind() == ErrorKind::Interrupted => {}
                Err(_) => return Err(Gone),
            }
        }
        Ok(())
    }
}

impl Wire for WebSocket {
    fn hear(&mut self, into: &mut [u8]) -> Result<Option<usize>, Gone> {
        loop {
            loop {
                let (kind, len) = match self.frame(into) {
                    Ok(Some(one)) => one,
                    Ok(None) => break,
                    Err(why) => {
                        self.end(why);
                        return Err(Gone);
                    }
                };
                if !self.count() {
                    self.end(Why::TOO_MANY);
                    return Err(Gone);
                }
                match kind {
                    BINARY => return Ok(Some(len)),
                    PING if len <= SHORT => {
                        let mut said = [0; SHORT];
                        said[..len].copy_from_slice(&into[..len]);
                        self.pong = Some((said, len));
                    }
                    PONG => {}
                    // Also `CLOSE`: whoever says it is about to go, and the stream's end tells the rest.
                    _ => return Err(Gone),
                }
            }
            match self.stream.read(&mut self.came[self.came_len..]) {
                Ok(0) => return Err(Gone),
                Ok(n) => self.came_len += n,
                Err(e) if e.kind() == ErrorKind::WouldBlock => return Ok(None),
                Err(e) if e.kind() == ErrorKind::Interrupted => {}
                Err(_) => return Err(Gone),
            }
        }
    }

    fn is_free(&mut self) -> Result<bool, Gone> {
        self.push()?;
        if self.rest.0 == self.rest.1
            && let Some((said, len)) = self.pong.take()
        {
            self.put(PONG, &mut |to| {
                to[..len].copy_from_slice(&said[..len]);
                len
            });
            self.push()?;
        }
        Ok(self.rest.0 == self.rest.1)
    }

    fn send(&mut self, write: &mut dyn FnMut(&mut [u8]) -> usize) -> Result<(), Gone> {
        debug_assert!(self.rest.0 == self.rest.1);
        if self.is_over {
            return Err(Gone);
        }
        self.put(BINARY, write);
        self.push()
    }

    fn end(&mut self, why: Why) {
        // In the middle of a message it can't be said.
        if self.is_over || self.rest.0 < self.rest.1 {
            return;
        }
        self.put(CLOSE, &mut |to| {
            let len = 2 + why.word.len();
            to[..2].copy_from_slice(&why.code.to_be_bytes());
            to[2..len].copy_from_slice(why.word.as_bytes());
            len
        });
        let _ = self.push();
        self.is_over = true;
    }
}

impl Drop for WebSocket {
    fn drop(&mut self) {
        // A page that hears this knows that it wasn't the line.
        if self.rest.0 == self.rest.1 && !self.is_over {
            self.put(CLOSE, &mut |_| 0);
            let _ = self.push();
        }
    }
}

/// What a server answers to the key of a client: SHA-1 of it and a fixed text, in base64.
pub fn accept(key: &str) -> String {
    let text = format!("{key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11");
    base64(&sha1(text.as_bytes()))
}

/// Nothing secret hangs on it: the handshake of a WebSocket asks for it by name.
fn sha1(text: &[u8]) -> [u8; 20] {
    let mut h = [
        0x6745_2301u32,
        0xEFCD_AB89,
        0x98BA_DCFE,
        0x1032_5476,
        0xC3D2_E1F0,
    ];
    let mut all = text.to_vec();
    all.push(0x80);
    while all.len() % 64 != 56 {
        all.push(0);
    }
    all.extend((text.len() as u64 * 8).to_be_bytes());
    for block in all.as_chunks::<64>().0 {
        let mut w = [0u32; 80];
        for (to, from) in w.iter_mut().zip(block.as_chunks::<4>().0) {
            *to = u32::from_be_bytes(*from);
        }
        for i in 16..80 {
            w[i] = (w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]).rotate_left(1);
        }
        let [mut a, mut b, mut c, mut d, mut e] = h;
        for (i, w) in w.iter().enumerate() {
            let (f, k) = match i {
                0..20 => (b & c | !b & d, 0x5A82_7999),
                20..40 => (b ^ c ^ d, 0x6ED9_EBA1),
                40..60 => (b & c | b & d | c & d, 0x8F1B_BCDC),
                _ => (b ^ c ^ d, 0xCA62_C1D6u32),
            };
            let next = a.rotate_left(5).wrapping_add(f).wrapping_add(e);
            let next = next.wrapping_add(k).wrapping_add(*w);
            (e, d, c, b, a) = (d, c, b.rotate_left(30), a, next);
        }
        for (h, v) in h.iter_mut().zip([a, b, c, d, e]) {
            *h = h.wrapping_add(v);
        }
    }
    let mut out = [0; 20];
    for (to, h) in out.as_chunks_mut::<4>().0.iter_mut().zip(h) {
        *to = h.to_be_bytes();
    }
    out
}

fn base64(bytes: &[u8]) -> String {
    const LETTERS: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::new();
    for three in bytes.chunks(3) {
        let n = three.iter().fold(0u32, |n, b| n << 8 | u32::from(*b));
        let n = n << (8 * (3 - three.len()));
        for i in 0..4 {
            let letter = LETTERS[(n >> (18 - 6 * i) & 63) as usize];
            out.push(if i <= three.len() {
                letter as char
            } else {
                '='
            });
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;
    use std::time::Duration;

    #[test]
    fn answers_a_key_as_the_standard_says() {
        let key = "dGhlIHNhbXBsZSBub25jZQ==";
        assert_eq!(accept(key), "s3pPLMBiTxaQ9kYGzzhZRbK+xOo=");
        let hex = |t: &str| sha1(t.as_bytes()).map(|b| format!("{b:02x}")).concat();
        assert_eq!(hex("abc"), "a9993e364706816aba3e25717850c26c9cd0d89d");
        assert_eq!(hex(""), "da39a3ee5e6b4b0d3255bfef95601890afd80709");
        // Long enough for a second block.
        let long = "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq";
        assert_eq!(hex(long), "84983e441c3bd26ebaae4aa1f95129e5e54670f1");
    }

    fn pair() -> (WebSocket, WebSocket, TcpStream) {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let page = TcpStream::connect(l.local_addr().unwrap()).unwrap();
        let raw = page.try_clone().unwrap();
        let ours = WebSocket::new(l.accept().unwrap().0, false).unwrap();
        (ours, WebSocket::new(page, true).unwrap(), raw)
    }
    fn wait(w: &mut WebSocket, into: &mut [u8]) -> Result<usize, Gone> {
        for _ in 0..2000 {
            if let Some(n) = w.hear(into)? {
                return Ok(n);
            }
            std::thread::sleep(Duration::from_millis(1));
        }
        panic!("nothing came");
    }

    #[test]
    fn messages_of_every_length_come_whole() {
        let (mut ours, mut page, _raw) = pair();
        let mut into = [0; MOST];
        for len in [0, 1, 125, 126, 900, MOST] {
            let sent = ours.send(&mut |to| {
                to[..len].fill(len as u8);
                len
            });
            assert_eq!(sent, Ok(()));
            assert_eq!(wait(&mut page, &mut into), Ok(len));
            assert!(into[..len].iter().all(|b| *b == len as u8));
        }
        // Several at once come one after the other.
        for n in 0..5u8 {
            assert_eq!(page.is_free(), Ok(true));
            let sent = page.send(&mut |to| {
                to[0] = n;
                1
            });
            assert_eq!(sent, Ok(()));
        }
        for n in 0..5u8 {
            assert_eq!(wait(&mut ours, &mut into), Ok(1));
            assert_eq!(into[0], n);
        }
        drop(ours);
        assert_eq!(wait(&mut page, &mut into), Err(Gone));
    }

    #[test]
    fn what_no_page_would_send_ends_it() {
        let bad: [(&str, &[u8]); 5] = [
            ("not masked", &[0x82, 0x01, 7]),
            ("in parts", &[0x02, 0x81, 0, 0, 0, 0, 7]),
            ("far too long", &[0x82, 0xff, 0, 0, 0, 0, 0, 0, 0, 0]),
            ("longer than we take", &[0x82, 0xfe, 0x40, 0, 0, 0, 0, 0]),
            ("goes", &[0x88, 0x80, 0, 0, 0, 0]),
        ];
        for (what, b) in bad {
            let (mut ours, _page, mut raw) = pair();
            raw.write_all(b).unwrap();
            assert_eq!(wait(&mut ours, &mut [0; 200]), Err(Gone), "{what}");
        }
    }

    #[test]
    fn a_ping_is_answered_also_if_it_comes_byte_by_byte() {
        let (mut ours, _page, mut raw) = pair();
        for b in [0x89, 0x82, 0, 0, 0, 0, 5, 6, 0x82, 0x81, 1, 0, 0, 0, 9] {
            raw.write_all(&[b]).unwrap();
            std::thread::sleep(Duration::from_millis(1));
        }
        let mut into = [0; 200];
        assert_eq!((wait(&mut ours, &mut into), into[0]), (Ok(1), 8));
        assert_eq!(ours.is_free(), Ok(true));
        let mut back = [0; 4];
        std::thread::sleep(Duration::from_millis(20));
        raw.read_exact(&mut back).unwrap();
        assert_eq!(back, [0x8a, 2, 5, 6]);
    }

    #[test]
    fn who_talks_without_end_hears_why_they_have_to_go() {
        let (mut ours, _page, mut raw) = pair();
        let mut into = [0; 200];
        // As a line that hung for some seconds: all of it is heard.
        let one = [0x82, 0x81, 0, 0, 0, 0, 7];
        raw.write_all(&one.repeat(150)).unwrap();
        for _ in 0..150 {
            assert_eq!(wait(&mut ours, &mut into), Ok(1));
        }
        // Pings count like all else.
        raw.write_all(&[0x89, 0x80, 0, 0, 0, 0].repeat(150))
            .unwrap();
        assert_eq!(wait(&mut ours, &mut into), Err(Gone));
        std::thread::sleep(Duration::from_millis(20));
        let mut back = [0; 4];
        raw.read_exact(&mut back).unwrap();
        assert_eq!(back[0], 0x88);
        assert_eq!(u16::from_be_bytes([back[2], back[3]]), 1008);
    }

    #[test]
    fn who_reads_nothing_holds_up_nobody() {
        let (mut ours, _page, _raw) = pair();
        let mut sent = 0;
        while ours.is_free() == Ok(true) {
            assert_eq!(ours.send(&mut |to| to.len()), Ok(()));
            sent += 1;
            assert!(sent < 10_000);
        }
        assert_eq!(ours.is_free(), Ok(false));
    }
}
