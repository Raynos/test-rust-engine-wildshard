//! Just enough HTTP/1.1 for one browser on the same computer: GET, HEAD, ranges, and
//! connections that stay open.

use std::fs::File;
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom, Write};
use std::net::{IpAddr, TcpStream};
use std::path::{Component, Path, PathBuf};
use std::time::{Duration, Instant};

use crate::door::{Door, is_ours};
use crate::live;
use crate::{Site, wire};

const LONGEST_LINE: u64 = 8 * 1024;
const MOST_HEADERS: usize = 100;

#[derive(Debug, Default, PartialEq)]
struct Request {
    method: String,
    target: String,
    host: String,
    range: Option<String>,
    close: bool,
    /// Of a page that wants a WebSocket: whose it is, and what the answer is reckoned from.
    origin: String,
    key: Option<String>,
    /// Who asks, by the word of the program in front.
    from: Option<String>,
}

pub fn serve(stream: TcpStream, site: &Site) {
    let _ = stream.set_nodelay(true);
    // Between two files a browser keeps its line. Who only wants the others has nothing to wait for.
    let waits = if site.door.hands_out { 60 } else { 10 };
    let _ = stream.set_read_timeout(Some(Duration::from_secs(waits)));
    let Ok(mut out) = stream.try_clone() else {
        return;
    };
    let mut input = BufReader::new(stream);
    while let Some(request) = read_request(&mut input) {
        if let (Some(live), Some(key)) = (&site.live, joins(&request, &site.door)) {
            let Ok(address) = address(&request, &site.door) else {
                let _ = plain(&mut out, "400 Bad Request", "nobody knows who asks");
                return;
            };
            let Ok(pass) = site.door.enter(address, Instant::now()) else {
                let what = "too many lines from this address";
                let _ = plain(&mut out, "429 Too Many Requests", what);
                return;
            };
            // Nobody says a word before the answer, so nothing has been read too far.
            if join(&mut out, key).is_ok() {
                live.enter(out, pass);
            }
            return;
        }
        // An error here means the browser went away, so there is nobody to tell.
        if answer(&request, site, &mut out).is_err() || request.close {
            return;
        }
    }
}

fn read_line(input: &mut impl BufRead) -> Option<String> {
    let mut line = Vec::new();
    input.take(LONGEST_LINE).read_until(b'\n', &mut line).ok()?;
    if line.pop() != Some(b'\n') {
        return None;
    }
    String::from_utf8(line)
        .ok()
        .map(|l| l.trim_end().to_string())
}

fn read_request(input: &mut impl BufRead) -> Option<Request> {
    let first = read_line(input)?;
    let mut words = first.split(' ');
    let mut r = Request {
        method: words.next()?.into(),
        target: words.next()?.into(),
        ..Default::default()
    };
    for _ in 0..MOST_HEADERS {
        let line = read_line(input)?;
        if line.is_empty() {
            return Some(r);
        }
        let (name, value) = line.split_once(':')?;
        let value = value.trim();
        match name.to_ascii_lowercase().as_str() {
            "host" => r.host = value.into(),
            "origin" => r.origin = value.into(),
            "sec-websocket-key" => r.key = Some(value.into()),
            "range" => r.range = Some(value.into()),
            "x-real-ip" => r.from = Some(value.into()),
            "connection" => r.close = value.eq_ignore_ascii_case("close"),
            // We never read bodies, so what follows one can't be trusted.
            "content-length" | "transfer-encoding" => r.close = true,
            _ => {}
        }
    }
    None
}

fn answer(r: &Request, site: &Site, out: &mut impl Write) -> std::io::Result<()> {
    std::thread::sleep(site.throttle.latency);
    let is_stats = r.target.strip_prefix(live::PATH) == Some("/stats");
    // The numbers are for whoever sits at this computer, and not for whom the program in front lets through.
    if !site.door.hands_out && !(is_stats && r.from.is_none()) {
        return plain(out, "404 Not Found", "there is no page here");
    }
    // Another website could point its own name at 127.0.0.1 and read our files.
    if !is_ours(&r.host) {
        return plain(out, "403 Forbidden", "only for this computer");
    }
    if r.method != "GET" && r.method != "HEAD" {
        return plain(out, "405 Method Not Allowed", "only GET and HEAD");
    }
    if let Some(live) = site.live.as_ref().filter(|_| is_stats) {
        return text(out, "200 OK", "application/json", &live.stats());
    }
    let Some(path) = find(&r.target, site) else {
        return plain(out, "404 Not Found", "no such file");
    };
    let Ok(mut file) = File::open(&path) else {
        return plain(out, "404 Not Found", "no such file");
    };
    let size = file.metadata()?.len();
    let (status, from, length, mut extra) = match r.range.as_deref().map(|v| parse_range(v, size)) {
        None | Some(Range::Ignore) => ("200 OK", 0, size, String::new()),
        Some(Range::Part(from, to)) => (
            "206 Partial Content",
            from,
            to - from + 1,
            format!("Content-Range: bytes {from}-{to}/{size}\r\n"),
        ),
        Some(Range::Impossible) => {
            head(
                out,
                "416 Range Not Satisfiable",
                "text/plain",
                0,
                &format!("Content-Range: bytes */{size}\r\n"),
                true,
            )?;
            return out.flush();
        }
    };
    // So the page knows, without asking, that there is somebody to see others with. Asking in vain would leave
    // an error in the console.
    if site.live.is_some() && path.extension().is_some_and(|e| e == "html") {
        extra += "Server-Timing: live\r\n";
    }
    head(out, status, mime(&path), length, &extra, path != site.dir.join(FRESH))?;
    if r.method == "GET" {
        file.seek(SeekFrom::Start(from))?;
        let mut left = length;
        let mut chunk = vec![0; site.throttle.chunk()];
        while left > 0 {
            let want = chunk.len().min(left as usize);
            // Exactly what the header promised: a file that shrank ends the connection.
            file.read_exact(&mut chunk[..want])?;
            std::thread::sleep(site.throttle.book(want, Instant::now()));
            out.write_all(&chunk[..want])?;
            left -= want as u64;
        }
    }
    out.flush()
}

/// The page that is there to be without isolation: between it and the others Safari takes a new process.
const FRESH: &str = "fresh.html";

fn head(
    out: &mut impl Write,
    status: &str,
    kind: &str,
    length: u64,
    extra: &str,
    isolated: bool,
) -> std::io::Result<()> {
    // These two isolate the page, which gives it shared memory and finer clocks.
    let policies = if isolated {
        "Cross-Origin-Opener-Policy: same-origin\r\nCross-Origin-Embedder-Policy: require-corp\r\n"
    } else {
        ""
    };
    let text = format!(
        "HTTP/1.1 {status}\r\n\
         Content-Type: {kind}\r\n\
         Content-Length: {length}\r\n\
         Accept-Ranges: bytes\r\n\
         Cache-Control: no-store\r\n\
         {policies}\
         Cross-Origin-Resource-Policy: same-origin\r\n\
         X-Content-Type-Options: nosniff\r\n\
         {extra}\r\n"
    );
    out.write_all(text.as_bytes())
}

/// The key of a page that wants to see others. A page of another website may ask too, so it says whose it is.
fn joins<'a>(r: &'a Request, door: &Door) -> Option<&'a str> {
    let is_right = r.method == "GET" && r.target == live::PATH && door.knows(&r.origin, &r.host);
    r.key.as_deref().filter(|_| is_right)
}

/// Where they come from. `None`: from this computer, since nobody else gets here but through the program in front,
/// and that one always says who it is.
fn address(r: &Request, door: &Door) -> Result<Option<IpAddr>, std::net::AddrParseError> {
    let said = r.from.as_deref().filter(|_| door.behind);
    said.map(str::parse).transpose()
}

fn join(out: &mut impl Write, key: &str) -> std::io::Result<()> {
    let accept = wire::accept(key);
    let text = format!(
        "HTTP/1.1 101 Switching Protocols\r\n\
         Upgrade: websocket\r\n\
         Connection: Upgrade\r\n\
         Sec-WebSocket-Accept: {accept}\r\n\r\n"
    );
    out.write_all(text.as_bytes())
}

fn plain(out: &mut impl Write, status: &str, what: &str) -> std::io::Result<()> {
    text(out, status, "text/plain; charset=utf-8", what)
}

fn text(out: &mut impl Write, status: &str, kind: &str, text: &str) -> std::io::Result<()> {
    head(out, status, kind, text.len() as u64, "", true)?;
    out.write_all(text.as_bytes())?;
    out.flush()
}

#[derive(Debug, PartialEq)]
enum Range {
    /// First and last byte, both included.
    Part(u64, u64),
    Impossible,
    /// Not understood. The standard says to send the whole file.
    Ignore,
}

fn parse_range(value: &str, size: u64) -> Range {
    let Some((a, b)) = value.strip_prefix("bytes=").and_then(|v| v.split_once('-')) else {
        return Range::Ignore;
    };
    let last = size.saturating_sub(1);
    let (from, to) = match (a.parse::<u64>(), b.parse::<u64>()) {
        (Ok(a), Ok(b)) if a <= b => (a, b.min(last)),
        (Ok(a), Err(_)) if b.is_empty() => (a, last),
        (Err(_), Ok(0)) if a.is_empty() => return Range::Impossible,
        (Err(_), Ok(n)) if a.is_empty() => (size.saturating_sub(n), last),
        _ => return Range::Ignore,
    };
    if from >= size {
        Range::Impossible
    } else {
        Range::Part(from, to)
    }
}

/// Turns the address into a file inside one of the two folders, or nothing.
fn find(target: &str, site: &Site) -> Option<PathBuf> {
    let path = decode(target.split(['?', '#']).next()?)?;
    let path = path.strip_prefix('/')?;
    let (root, rest) = match path.strip_prefix("data/") {
        Some(rest) => (site.data.canonicalize().ok()?, rest),
        None => (site.dir.clone(), path),
    };
    let rest = if rest.is_empty() { "index.html" } else { rest };
    if !Path::new(rest)
        .components()
        .all(|c| matches!(c, Component::Normal(_)))
    {
        return None;
    }
    // A link inside the folder must not lead out of it either.
    let full = root.join(rest).canonicalize().ok()?;
    (full.starts_with(&root) && full.is_file()).then_some(full)
}

fn decode(s: &str) -> Option<String> {
    let mut out = Vec::with_capacity(s.len());
    let mut bytes = s.bytes();
    while let Some(b) = bytes.next() {
        if b == b'%' {
            let pair = [bytes.next()?, bytes.next()?];
            out.push(u8::from_str_radix(std::str::from_utf8(&pair).ok()?, 16).ok()?);
        } else {
            out.push(b);
        }
    }
    String::from_utf8(out).ok().filter(|s| !s.contains('\0'))
}

fn mime(path: &Path) -> &'static str {
    match path.extension().and_then(|e| e.to_str()).unwrap_or("") {
        "html" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" | "map" => "application/json",
        "webmanifest" => "application/manifest+json",
        "wasm" => "application/wasm",
        "wgsl" | "txt" | "md" => "text/plain; charset=utf-8",
        "png" => "image/png",
        "webp" => "image/webp",
        "m4a" => "audio/mp4",
        "mp3" => "audio/mpeg",
        "jpg" | "jpeg" => "image/jpeg",
        "svg" => "image/svg+xml",
        "ico" => "image/x-icon",
        _ => "application/octet-stream",
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::throttle::Throttle;

    /// Gone when it goes out of use.
    struct Temp(std::path::PathBuf);

    impl Drop for Temp {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    thread_local! {
        /// Each test has a thread of its own, and that ends with it, also when it fails.
        static FOLDERS: std::cell::RefCell<Vec<Temp>> = const { std::cell::RefCell::new(Vec::new()) };
    }

    /// A folder with a page, a shard file and a secret beside them.
    fn site(name: &str) -> Site {
        let root =
            std::env::temp_dir().join(format!("engine2-server-{name}-{}", std::process::id()));
        FOLDERS.with(|f| f.borrow_mut().push(Temp(root.clone())));
        let (dir, data) = (root.join("dist"), root.join("out"));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::create_dir_all(&data).unwrap();
        std::fs::write(dir.join("index.html"), "<p>hi</p>").unwrap();
        std::fs::write(dir.join("client_bg.wasm"), b"\0asm").unwrap();
        std::fs::write(dir.join(FRESH), "<p>on</p>").unwrap();
        std::fs::write(data.join(FRESH), "<p>no</p>").unwrap();
        std::fs::write(data.join("zone.wshard"), b"0123456789").unwrap();
        std::fs::write(root.join("secret.txt"), "no").unwrap();
        let _ = std::os::unix::fs::symlink(root.join("secret.txt"), dir.join("link.txt"));
        Site {
            dir: dir.canonicalize().unwrap(),
            data,
            throttle: Throttle::new(None, Duration::ZERO),
            live: Some(live::Live::open("no folder".into(), None)),
            door: Door::default(),
        }
    }

    fn ask(site: &Site, text: &str) -> String {
        let r = read_request(&mut text.as_bytes()).unwrap();
        let mut out = Vec::new();
        answer(&r, site, &mut out).unwrap();
        String::from_utf8(out).unwrap()
    }

    fn get(site: &Site, path: &str, more: &str) -> String {
        ask(
            site,
            &format!("GET {path} HTTP/1.1\r\nHost: 127.0.0.1:8200\r\n{more}\r\n"),
        )
    }

    #[test]
    fn one_file_alone_comes_without_isolation() {
        let s = site("fresh");
        let isolated = |path: &str, more: &str| {
            let text = get(&s, path, more);
            let has = |h: &str| text.contains(&format!("{h}\r\n"));
            [has("Cross-Origin-Opener-Policy: same-origin"), has("Cross-Origin-Embedder-Policy: require-corp")]
        };
        for path in ["/fresh.html", "/fresh.html?own=22", "/fresh.html?/index.html"] {
            assert!(get(&s, path, "").ends_with("\r\n\r\n<p>on</p>"), "{path}");
            assert_eq!(isolated(path, ""), [false; 2], "{path}");
        }
        for path in ["/", "/index.html", "/?fresh.html", "/client_bg.wasm", "/data/zone.wshard", "/data/fresh.html", "/nothing", "/x/fresh.html"] {
            assert_eq!(isolated(path, ""), [true; 2], "{path}");
        }
        assert_eq!(isolated("/data/zone.wshard", "Range: bytes=2-4\r\n"), [true; 2]);
        assert_eq!(isolated("/data/zone.wshard", "Range: bytes=20-\r\n"), [true; 2]);
    }

    #[test]
    fn sends_files_with_the_right_headers() {
        let s = site("files");
        let page = get(&s, "/?mode=scene", "");
        assert!(page.starts_with("HTTP/1.1 200 OK\r\n") && page.ends_with("<p>hi</p>"));
        for h in [
            "Content-Type: text/html; charset=utf-8",
            "Content-Length: 9",
            "Cache-Control: no-store",
            "Cross-Origin-Opener-Policy: same-origin",
            "Cross-Origin-Embedder-Policy: require-corp",
        ] {
            assert!(page.contains(h), "{h}");
        }
        assert!(get(&s, "/client_bg.wasm", "").contains("Content-Type: application/wasm\r\n"));
        let head = ask(&s, "HEAD / HTTP/1.1\r\nHost: localhost:1\r\n\r\n");
        assert!(head.contains("Content-Length: 9") && head.ends_with("\r\n\r\n"));
    }

    #[test]
    fn sends_parts() {
        let s = site("parts");
        let part = get(&s, "/data/zone.wshard", "Range: bytes=2-4\r\n");
        assert!(part.starts_with("HTTP/1.1 206") && part.ends_with("\r\n\r\n234"));
        assert!(part.contains("Content-Range: bytes 2-4/10\r\n"));
        assert!(get(&s, "/data/zone.wshard", "Range: bytes=10-\r\n").starts_with("HTTP/1.1 416"));
    }

    #[test]
    fn understands_ranges() {
        assert_eq!(parse_range("bytes=0-0", 10), Range::Part(0, 0));
        assert_eq!(parse_range("bytes=4-", 10), Range::Part(4, 9));
        assert_eq!(parse_range("bytes=-3", 10), Range::Part(7, 9));
        assert_eq!(parse_range("bytes=-30", 10), Range::Part(0, 9));
        assert_eq!(parse_range("bytes=5-99", 10), Range::Part(5, 9));
        assert_eq!(parse_range("bytes=0-", 0), Range::Impossible);
        assert_eq!(parse_range("bytes=-0", 10), Range::Impossible);
        assert_eq!(parse_range("bytes=5-2", 10), Range::Ignore);
        assert_eq!(parse_range("bytes=0-1,4-5", 10), Range::Ignore);
        assert_eq!(parse_range("lines=1-2", 10), Range::Ignore);
    }

    #[test]
    fn never_leaves_its_folders() {
        let s = site("escape");
        for path in [
            "/../secret.txt",
            "/%2e%2e/secret.txt",
            "/data/../../secret.txt",
            "/link.txt",
            "/data//etc/hosts",
            "//etc/hosts",
            "/%",
            "/data",
            "/missing",
        ] {
            assert!(get(&s, path, "").starts_with("HTTP/1.1 404"), "{path}");
        }
    }

    #[test]
    fn refuses_other_names_and_methods() {
        let s = site("names");
        let r = ask(&s, "GET / HTTP/1.1\r\nHost: evil.example:8200\r\n\r\n");
        assert!(r.starts_with("HTTP/1.1 403"));
        assert!(ask(&s, "GET / HTTP/1.1\r\n\r\n").starts_with("HTTP/1.1 403"));
        let r = ask(&s, "POST / HTTP/1.1\r\nHost: localhost\r\n\r\n");
        assert!(r.starts_with("HTTP/1.1 405"));
    }

    #[test]
    fn only_our_own_page_may_join() {
        let ask = |origin: &str, host: &str, path: &str| {
            let r = Request {
                method: "GET".into(),
                target: path.into(),
                host: host.into(),
                origin: origin.into(),
                key: Some("k".into()),
                ..Default::default()
            };
            joins(&r, &Door::default()).is_some()
        };
        assert!(ask("http://127.0.0.1:8200", "127.0.0.1:8200", "/live"));
        assert!(ask("http://localhost:1", "localhost:1", "/live"));
        assert!(!ask("https://evil.example", "127.0.0.1:8200", "/live"));
        assert!(!ask("http://localhost.evil.example", "127.0.0.1", "/live"));
        assert!(!ask("", "127.0.0.1", "/live"));
        assert!(!ask("http://127.0.0.1", "evil.example", "/live"));
        assert!(!ask("http://127.0.0.1", "127.0.0.1", "/"));
    }

    #[test]
    fn the_page_says_whether_others_can_be_seen() {
        let mut s = site("live");
        assert!(get(&s, "/", "").contains("Server-Timing: live\r\n"));
        assert!(!get(&s, "/client_bg.wasm", "").contains("Server-Timing"));
        assert!(get(&s, "/live/stats", "").contains("\"people\":0"));
        s.live = None;
        assert!(!get(&s, "/", "").contains("Server-Timing"));
        assert!(get(&s, "/live/stats", "").starts_with("HTTP/1.1 404"));
    }

    #[test]
    fn a_server_for_people_alone_shows_nothing_else() {
        let mut s = site("alone");
        s.door.hands_out = false;
        for path in ["/", "/index.html", "/data/zone.wshard", "/live"] {
            assert!(get(&s, path, "").starts_with("HTTP/1.1 404"), "{path}");
        }
        assert!(get(&s, "/live/stats", "").contains("\"people\":0"));
        let through = get(&s, "/live/stats", "X-Real-IP: 192.0.2.1\r\n");
        assert!(through.starts_with("HTTP/1.1 404"));
    }

    #[test]
    fn who_asks_is_only_believed_from_the_program_in_front() {
        let from = |said: Option<&str>, behind: bool| {
            let r = Request {
                from: said.map(Into::into),
                ..Default::default()
            };
            let door = Door {
                behind,
                ..Default::default()
            };
            address(&r, &door)
        };
        assert_eq!(from(Some("192.0.2.1"), false), Ok(None));
        assert_eq!(from(None, true), Ok(None));
        assert_eq!(
            from(Some("192.0.2.1"), true),
            Ok(Some([192, 0, 2, 1].into()))
        );
        assert!(from(Some("somebody"), true).is_err());
    }

    #[test]
    fn bad_requests_end_the_connection() {
        assert_eq!(read_request(&mut "GET\r\n\r\n".as_bytes()), None);
        assert_eq!(
            read_request(&mut "GET / HTTP/1.1\r\nno colon\r\n\r\n".as_bytes()),
            None
        );
        let long = format!("GET /{} HTTP/1.1\r\n\r\n", "a".repeat(9000));
        assert_eq!(read_request(&mut long.as_bytes()), None);
    }
}
