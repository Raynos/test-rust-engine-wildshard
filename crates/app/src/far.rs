//! A line to a server on another computer, over wss. The system's own WebSocket holds it: it checks the certificate
//! as for any web page, and nothing here can turn that off.

use std::sync::Arc;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender, TryRecvError, channel};
use std::time::Duration;

use block2::RcBlock;
use objc2::AnyThread;
use objc2::rc::{Retained, autoreleasepool};
use objc2_foundation::{
    NSData, NSError, NSMutableURLRequest, NSString, NSURL, NSURLSession, NSURLSessionConfiguration,
    NSURLSessionWebSocketCloseCode, NSURLSessionWebSocketMessage, NSURLSessionWebSocketTask,
};
use server::wire::{Gone, Wire};

/// The longest message that goes out.
const MOST: usize = 256;

pub struct Far {
    session: Retained<NSURLSession>,
    task: Retained<NSURLSessionWebSocketTask>,
    came: Receiver<Vec<u8>>,
    /// What `wait` has taken already.
    next: Option<Vec<u8>>,
    /// Messages that haven't left yet.
    on_their_way: Arc<AtomicU32>,
}

/// Hands over the next message, and asks for the one after it. Ends with the line, and `to` with it.
fn listen(task: &Retained<NSURLSessionWebSocketTask>, to: Sender<Vec<u8>>) {
    let same = task.clone();
    let came = RcBlock::new(
        move |said: *mut NSURLSessionWebSocketMessage, _: *mut NSError| {
            // SAFETY: a message or null, there for as long as the block runs.
            let Some(said) = (unsafe { said.as_ref() }) else {
                return;
            };
            // Words that aren't bytes are none of ours, and an empty message says so.
            let bytes = said.data().map_or(vec![], |d| d.to_vec());
            if to.send(bytes).is_ok() {
                listen(&same, to.clone());
            }
        },
    );
    // SAFETY: all that the block holds may go to another thread.
    unsafe { task.receiveMessageWithCompletionHandler(&came) };
}

impl Far {
    /// `address` is `wss://<name>/live`. Comes back at once: whether anybody answers shows later.
    pub fn new(address: &str) -> Option<Far> {
        autoreleasepool(|_| {
            let url = NSURL::URLWithString(&NSString::from_str(address))?;
            let ask = NSMutableURLRequest::requestWithURL(&url);
            // The server only lets pages in that it knows, and this program has none: it comes from the server's own.
            let name = url.host()?;
            let port = url.port().map_or(String::new(), |p| format!(":{p}"));
            let from = format!("https://{name}{port}");
            let field = NSString::from_str("Origin");
            ask.setValue_forHTTPHeaderField(Some(&NSString::from_str(&from)), &field);
            // It keeps nothing on the disk.
            let how = NSURLSessionConfiguration::ephemeralSessionConfiguration();
            let session = NSURLSession::sessionWithConfiguration(&how);
            let task = session.webSocketTaskWithRequest(&ask);
            let (to, came) = channel();
            listen(&task, to);
            task.resume();
            Some(Far {
                session,
                task,
                came,
                next: None,
                on_their_way: Arc::default(),
            })
        })
    }
    /// Until something comes, or so many milliseconds.
    pub fn wait(&mut self, ms: f64) {
        if self.next.is_none() {
            let long = Duration::from_secs_f64(ms.clamp(1.0, 100.0) / 1000.0);
            match self.came.recv_timeout(long) {
                Ok(said) => self.next = Some(said),
                Err(RecvTimeoutError::Timeout | RecvTimeoutError::Disconnected) => {}
            }
        }
    }
}

impl Wire for Far {
    fn hear(&mut self, into: &mut [u8]) -> Result<Option<usize>, Gone> {
        let said = match self.next.take().map_or_else(|| self.came.try_recv(), Ok) {
            Ok(said) => said,
            Err(TryRecvError::Empty) => return Ok(None),
            Err(TryRecvError::Disconnected) => {
                // Why the server ended it, where a line on this computer has it too.
                let why = u16::try_from(self.task.closeCode().0).unwrap_or(0);
                into[..2].copy_from_slice(&why.to_be_bytes());
                return Err(Gone);
            }
        };
        let Some(to) = into.get_mut(..said.len()).filter(|to| !to.is_empty()) else {
            return Err(Gone);
        };
        to.copy_from_slice(&said);
        Ok(Some(said.len()))
    }
    fn is_free(&mut self) -> Result<bool, Gone> {
        Ok(self.on_their_way.load(Ordering::Acquire) == 0)
    }
    fn send(&mut self, write: &mut dyn FnMut(&mut [u8]) -> usize) -> Result<(), Gone> {
        let mut all = [0; MOST];
        let len = write(&mut all);
        autoreleasepool(|_| {
            let data = NSData::with_bytes(&all[..len]);
            let said = NSURLSessionWebSocketMessage::initWithData(
                NSURLSessionWebSocketMessage::alloc(),
                &data,
            );
            self.on_their_way.fetch_add(1, Ordering::AcqRel);
            let left = self.on_their_way.clone();
            // If it doesn't leave, the line is over, and whoever listens hears that.
            let gone = RcBlock::new(move |_: *mut NSError| {
                left.fetch_sub(1, Ordering::AcqRel);
            });
            // SAFETY: all that the block holds may go to another thread.
            unsafe { self.task.sendMessage_completionHandler(&said, &gone) };
        });
        Ok(())
    }
}

impl Drop for Far {
    fn drop(&mut self) {
        autoreleasepool(|_| {
            let bye = NSURLSessionWebSocketCloseCode::NormalClosure;
            self.task.cancelWithCloseCode_reason(bye, None);
            self.session.finishTasksAndInvalidate();
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use client::native::Why;
    use server::wire::{WebSocket, accept};
    use std::fs::File;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::process::{Command, Stdio};
    use std::time::Instant;

    /// Lets one in as `crates/server` does, and gives what they asked.
    fn let_in(door: &TcpListener) -> (String, WebSocket) {
        let (mut s, _) = door.accept().unwrap();
        let (mut head, mut b) = (Vec::new(), [0]);
        while !head.ends_with(b"\r\n\r\n") {
            s.read_exact(&mut b).unwrap();
            head.push(b[0]);
        }
        let head = String::from_utf8(head).unwrap();
        let field = |name: &str| {
            let is = |l: &&str| l.to_ascii_lowercase().starts_with(name);
            let line = head.lines().find(is).unwrap();
            line.split_once(": ").unwrap().1.to_string()
        };
        let key = accept(&field("sec-websocket-key"));
        let answer = format!(
            "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\
             Sec-WebSocket-Accept: {key}\r\n\r\n"
        );
        s.write_all(answer.as_bytes()).unwrap();
        (field("origin"), WebSocket::new(s, false).unwrap())
    }
    /// The next word, or the number with which it ended. At most 10 s.
    fn next(wire: &mut Far) -> Result<Vec<u8>, u16> {
        let (mut all, until) = ([0; 600], Instant::now() + Duration::from_secs(10));
        while Instant::now() < until {
            match wire.hear(&mut all) {
                Ok(Some(n)) => return Ok(all[..n].to_vec()),
                Ok(None) => wire.wait(20.0),
                Err(Gone) => return Err(u16::from_be_bytes([all[0], all[1]])),
            }
        }
        panic!("nothing came");
    }
    fn say(wire: &mut dyn Wire, all: &[u8]) {
        let put = &mut |to: &mut [u8]| {
            to[..all.len()].copy_from_slice(all);
            all.len()
        };
        wire.send(put).unwrap();
    }

    #[test]
    fn words_go_both_ways_and_the_last_one_has_its_number() {
        let door = TcpListener::bind("127.0.0.1:0").unwrap();
        let at = door.local_addr().unwrap();
        for last in [Some(Why::OTHER_RELEASE), Some(Why::FULL), None] {
            let mut far = Far::new(&format!("ws://{at}/live")).unwrap();
            say(&mut far, &[5; 28]);
            let (origin, mut room) = let_in(&door);
            assert_eq!(origin, format!("https://{at}"));
            let (mut heard, until) = ([0; 512], Instant::now() + Duration::from_secs(10));
            let len = loop {
                if let Some(n) = room.hear(&mut heard).unwrap() {
                    break n;
                }
                assert!(Instant::now() < until, "nothing came");
                std::thread::sleep(Duration::from_millis(1));
            };
            assert_eq!(heard[..len], [5; 28]);
            say(&mut room, &[7; 300]);
            say(&mut room, &[8; 3]);
            assert_eq!(next(&mut far), Ok(vec![7; 300]));
            assert_eq!(next(&mut far), Ok(vec![8; 3]));
            assert_eq!(far.is_free(), Ok(true));
            if let Some(why) = last {
                room.end(why);
            }
            drop(room);
            let ended = next(&mut far).unwrap_err();
            match last {
                Some(why) => assert_eq!(ended, why.code),
                None => assert!(![4001, 4002].contains(&ended), "{ended}"),
            }
        }
    }

    #[test]
    fn where_nobody_answers_it_ends_and_waits_for_nothing() {
        let began = Instant::now();
        // Nobody listens there any more.
        let at = TcpListener::bind("127.0.0.1:0").unwrap().local_addr();
        let mut none = Far::new(&format!("wss://{}/live", at.unwrap())).unwrap();
        // Somebody does here, and never says a word.
        let silent = TcpListener::bind("127.0.0.1:0").unwrap();
        let at = silent.local_addr().unwrap();
        let mut mute = Far::new(&format!("wss://{at}/live")).unwrap();
        say(&mut none, &[1]);
        say(&mut mute, &[1]);
        assert_eq!(mute.hear(&mut [0; 9]), Ok(None));
        assert!(began.elapsed() < Duration::from_secs(1));
        assert_eq!(next(&mut none), Err(0));
        drop(mute);
    }

    /// A server whose certificate nobody vouches for. It prints what it is asked.
    #[test]
    fn a_certificate_that_nobody_vouches_for_is_refused() {
        let at = std::env::temp_dir().join(format!("app-far-{}", std::process::id()));
        std::fs::create_dir_all(&at).unwrap();
        let [key, cert, heard] = ["key.pem", "cert.pem", "heard.txt"].map(|f| at.join(f));
        let openssl = || Command::new("/usr/bin/openssl");
        let made = openssl()
            .args([
                "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2",
            ])
            .args(["-subj", "/CN=localhost", "-keyout"])
            .arg(&key)
            .arg("-out")
            .arg(&cert)
            .output();
        assert!(made.unwrap().status.success());
        let free = TcpListener::bind("127.0.0.1:0").unwrap().local_addr();
        let port = free.unwrap().port().to_string();
        let mut server = openssl()
            .args(["s_server", "-accept", &port, "-key"])
            .arg(&key)
            .arg("-cert")
            .arg(&cert)
            .stdin(Stdio::piped())
            .stdout(File::create(&heard).unwrap())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        while std::net::TcpStream::connect(("127.0.0.1", port.parse().unwrap())).is_err() {
            std::thread::sleep(Duration::from_millis(20));
        }
        let has_heard = |what: &str| std::fs::read_to_string(&heard).unwrap().contains(what);
        let mut far = Far::new(&format!("wss://localhost:{port}/live")).unwrap();
        let ended = next(&mut far);
        let was_asked = has_heard("GET /live");
        // Whoever doesn't look at the certificate gets through, so the server does listen.
        let mut any = openssl()
            .args([
                "s_client",
                "-quiet",
                "-connect",
                &format!("localhost:{port}"),
            ])
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        any.stdin
            .as_mut()
            .unwrap()
            .write_all(b"GET /live\n")
            .unwrap();
        let until = Instant::now() + Duration::from_secs(10);
        while !has_heard("GET /live") && Instant::now() < until {
            std::thread::sleep(Duration::from_millis(20));
        }
        let hears = has_heard("GET /live");
        for c in [&mut any, &mut server] {
            c.kill().unwrap();
            c.wait().unwrap();
        }
        std::fs::remove_dir_all(&at).unwrap();
        assert_eq!((ended, was_asked, hears), (Err(0), false, true));
    }
}
