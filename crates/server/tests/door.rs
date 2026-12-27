//! The program itself, as it stands on a machine of its own, with real connections: who comes in, who doesn't, and
//! what they hear.

use net::{Hello, Mine, News, State, Welcome, Why};
use server::live::RESTARTS;
use server::wire::{Gone, WebSocket, Wire};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

const PAGE: &str = "https://example.org";

struct Server(Child, u16);
impl Server {
    fn start(words: &str) -> Server {
        let mut program = Command::new(env!("CARGO_BIN_EXE_server"));
        program.args("--port 0 --data /nowhere".split(' '));
        program.args(words.split_whitespace());
        let mut child = program.stdout(Stdio::piped()).spawn().unwrap();
        let mut said = BufReader::new(child.stdout.take().unwrap());
        let mut first = String::new();
        said.read_line(&mut first).unwrap();
        let port = first.trim().rsplit(':').next().unwrap();
        let port = port.split('/').next().unwrap().parse().expect("a port");
        // It goes on talking, and must not find the line cut.
        std::thread::spawn(move || std::io::copy(&mut said, &mut std::io::sink()));
        Server(child, port)
    }
    fn alone() -> Server {
        Server::start(&format!("--page no --behind yes --pages {PAGE}"))
    }

    /// The first line of the answer, and the stream if somebody was let in.
    fn ask(&self, path: &str, more: &str) -> (String, TcpStream) {
        let mut s = TcpStream::connect(("127.0.0.1", self.1)).unwrap();
        s.set_read_timeout(Some(Duration::from_secs(20))).unwrap();
        write!(s, "GET {path} HTTP/1.1\r\n{more}\r\n").unwrap();
        let (mut head, mut b) = (Vec::new(), [0]);
        while !head.ends_with(b"\r\n\r\n") {
            s.read_exact(&mut b).unwrap();
            head.push(b[0]);
        }
        let head = String::from_utf8(head).unwrap();
        (head.lines().next().unwrap().into(), s)
    }
    /// As the program in front passes a page on.
    fn come(&self, origin: &str, from: &str) -> (String, TcpStream) {
        let from = match from {
            "" => String::new(),
            _ => format!("X-Real-IP: {from}\r\n"),
        };
        self.ask(
            "/live",
            &format!(
                "Host: people.example.org\r\nOrigin: {origin}\r\n{from}Upgrade: websocket\r\n\
                 Connection: Upgrade\r\nSec-WebSocket-Version: 13\r\n\
                 Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n"
            ),
        )
    }
    fn enter(&self, from: &str) -> TcpStream {
        let (said, stream) = self.come(PAGE, from);
        assert!(said.contains(" 101 "), "{said}");
        stream
    }
}
impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

/// One whole message, with a mask of zeros.
fn frame(said: &[u8]) -> Vec<u8> {
    let mut b = vec![0x82, 0x80 | said.len() as u8, 0, 0, 0, 0];
    b.extend(said);
    b
}

/// Reads on until the server says why it ends the line.
fn last_word(s: &mut TcpStream) -> (u16, String) {
    loop {
        let mut head = [0; 2];
        s.read_exact(&mut head).expect("a last word");
        let mut len = usize::from(head[1]);
        if len == 126 {
            let mut long = [0; 2];
            s.read_exact(&mut long).unwrap();
            len = usize::from(u16::from_be_bytes(long));
        }
        let mut said = vec![0; len];
        s.read_exact(&mut said).unwrap();
        if head[0] == 0x88 {
            let code = u16::from_be_bytes([said[0], said[1]]);
            return (code, String::from_utf8(said[2..].into()).unwrap());
        }
    }
}
fn is(why: Why) -> (u16, String) {
    (why.code, why.word.into())
}

#[test]
fn without_any_word_it_serves_this_computer_and_nobody_else() {
    let s = Server::start("--dir .");
    let port = s.1;
    let own = |origin: &str| {
        let head = format!(
            "Host: 127.0.0.1:{port}\r\nOrigin: {origin}\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n"
        );
        s.ask("/live", &head).0
    };
    assert!(own(&format!("http://127.0.0.1:{port}")).contains(" 101 "));
    assert!(!own(PAGE).contains(" 101 "));
    // Whoever says they are from elsewhere isn't believed, and not counted either.
    assert!(!s.come(PAGE, "").0.contains(" 101 "));
    // It can't be reached under this computer's other addresses.
    let out = std::net::UdpSocket::bind("0.0.0.0:0").unwrap();
    let other = out.connect("192.0.2.1:9").and_then(|()| out.local_addr());
    if let Ok(other) = other.map(|a| a.ip()).as_ref()
        && !other.is_loopback()
    {
        let wait = Duration::from_secs(2);
        assert!(TcpStream::connect_timeout(&(*other, port).into(), wait).is_err());
    }
}

#[test]
fn alone_it_lets_in_the_named_page_and_shows_nothing_else() {
    let s = Server::alone();
    s.enter("192.0.2.1");
    for other in ["https://evil.example", "http://example.org", "null"] {
        assert!(!s.come(other, "192.0.2.1").0.contains(" 101 "), "{other}");
    }
    let through = "Host: people.example.org\r\nX-Real-IP: 192.0.2.1\r\n";
    for path in ["/", "/live/stats", "/data/world.wsworld"] {
        assert!(s.ask(path, through).0.contains(" 404 "), "{path}");
    }
    assert!(
        s.ask("/live/stats", "Host: 127.0.0.1\r\n")
            .0
            .contains(" 200 ")
    );
}

#[test]
fn one_address_gets_no_more_than_its_share() {
    let s = Server::start(&format!(
        "--page no --behind yes --per-address 5 --pages {PAGE}"
    ));
    let mut inside: Vec<_> = (0..5).map(|_| s.enter("192.0.2.1")).collect();
    assert!(s.come(PAGE, "192.0.2.1").0.contains(" 429 "));
    s.enter("192.0.2.2");
    // One leaves, and a new one finds the place free, as soon as the room has seen it.
    inside.pop();
    let begun = Instant::now();
    while !s.come(PAGE, "192.0.2.1").0.contains(" 101 ") {
        assert!(
            begun.elapsed() < Duration::from_secs(5),
            "the place stays taken"
        );
        std::thread::sleep(Duration::from_millis(200));
    }
    // Who comes and goes all the time has to wait, too.
    let quick = (0..60).filter(|_| {
        let let_in = s.come(PAGE, "192.0.2.3").0.contains(" 101 ");
        std::thread::sleep(Duration::from_millis(60));
        let_in
    });
    let quick = quick.count();
    assert!((40..50).contains(&quick), "{quick}");
}

#[test]
fn whoever_talks_too_much_or_too_long_hears_so() {
    let s = Server::alone();
    let hello = frame(&Hello::OURS.write());
    let mut long = s.enter("192.0.2.1");
    long.write_all(&hello).unwrap();
    // A message of 60,000 bytes: its first eight are enough.
    long.write_all(&[0x82, 0xfe, 0xea, 0x60, 0, 0, 0, 0])
        .unwrap();
    assert_eq!(last_word(&mut long), is(Why::TOO_LARGE));

    let mut many = s.enter("192.0.2.1");
    many.write_all(&hello).unwrap();
    many.write_all(&frame(&[3; 9]).repeat(400)).unwrap();
    assert_eq!(last_word(&mut many), is(Why::TOO_MANY));
}

#[test]
fn a_page_of_another_release_hears_that_it_should_load_again() {
    let s = Server::alone();
    let newer = Hello {
        release: !Hello::OURS.release,
        ..Hello::OURS
    };
    for hello in [&newer.write()[..], &[0, 5]] {
        let mut old = s.enter("192.0.2.1");
        old.write_all(&frame(hello)).unwrap();
        // It hasn't heard that yet, and goes on talking.
        for _ in 0..5 {
            old.write_all(&frame(&[3; 9])).unwrap();
        }
        assert_eq!(last_word(&mut old), is(Why::OTHER_RELEASE));
    }
}

#[test]
fn a_page_that_talks_as_pages_do_is_never_cut_off() {
    let s = Server::alone();
    let mut wire = WebSocket::new(s.enter("192.0.2.1"), true).unwrap();
    let say = |wire: &mut WebSocket, said: &[u8]| {
        assert_eq!(wire.is_free(), Ok(true));
        wire.send(&mut |to| {
            to[..said.len()].copy_from_slice(said);
            said.len()
        })
    };
    say(&mut wire, &Hello::OURS.write()).unwrap();
    let (mut into, mut news, mut is_in) = (vec![0; News::MOST_BYTES], 0, false);
    let begun = Instant::now();
    let mut heard = 0;
    for tick in 0..240u32 {
        std::thread::sleep(Duration::from_millis(50));
        let mine = Mine {
            watches: false,
            heard,
            time: begun.elapsed().as_millis() as u32,
            state: State::default(),
            goes: None,
            begun: 0,
        };
        let mut b = [0; Mine::MOST_BYTES];
        let len = mine.write(&mut b);
        say(&mut wire, &b[..len]).unwrap();
        if tick < 20 || tick.is_multiple_of(20) {
            say(&mut wire, &net::Ask { sent: 1.0 }.write()).unwrap();
        }
        loop {
            match wire.hear(&mut into) {
                Ok(Some(len)) => {
                    is_in |= Welcome::read(&into[..len]).is_some_and(Welcome::fits);
                    if let Some(n) = News::read(&into[..len]) {
                        (news, heard) = (news + 1, n.time as u16);
                    }
                }
                Ok(None) => break,
                Err(Gone) => panic!("cut off after {tick} words"),
            }
        }
    }
    assert!(is_in && news > 5, "{is_in} {news}");
}

#[test]
fn told_to_end_it_says_to_everybody_that_it_starts_again() {
    let mut s = Server::alone();
    let mut pages: Vec<TcpStream> = (1..4).map(|i| s.enter(&format!("192.0.2.{i}"))).collect();
    for page in &mut pages {
        page.write_all(&frame(&Hello::OURS.write())).unwrap();
    }
    std::thread::sleep(Duration::from_millis(300));
    // As systemd does it.
    let kill = Command::new("kill").args(["-TERM", &s.0.id().to_string()]).status();
    assert!(kill.unwrap().success());
    let since = Instant::now();
    for page in &mut pages {
        assert_eq!(last_word(page), is(RESTARTS));
    }
    assert!(s.0.wait().unwrap().success());
    assert!(since.elapsed() < Duration::from_secs(3), "{:?}", since.elapsed());
}
