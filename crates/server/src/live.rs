//! The thread that owns the [`Room`], and the way into it for whoever comes by the page's own address.

use crate::door::Pass;
use crate::room::{Room, Stats};
use crate::wire::{WebSocket, Wire};
use crate::yards::{self, Yards};
use net::{TICK_MS, Why};
use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{Receiver, SyncSender, sync_channel};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

/// Where a page asks for its WebSocket. With `/stats` behind it: how the server does.
pub const PATH: &str = "/live";
/// It comes back in a moment, and the page may ask again soon: `web/live.js` knows the number. It stands here and not in `net`, or the
/// print of that code would be another one, and the pages of the release before would be shut out for a word that only the server says.
pub const RESTARTS: Why = Why { code: 4003, word: "the server starts again" };
/// Set once the program is told to end: then everybody here hears that the server starts again.
pub static ENDS: AtomicBool = AtomicBool::new(false);
/// So long the program then goes on, for that word to get out.
pub const LAST_WORDS: Duration = Duration::from_millis(400);
/// Whoever comes while so many wait at the door has to come again.
const DOOR: usize = 256;

#[derive(Clone, Copy, Debug, Default)]
struct Told {
    stats: Stats,
    yards: yards::Stats,
    /// Seconds since the start, of the thread's work in all, and the longest tick of the last second.
    up: f64,
    work: f64,
    longest: f64,
}

pub struct Live {
    door: SyncSender<Box<dyn Wire>>,
    told: Arc<Mutex<Told>>,
}

impl Live {
    /// `data`: the folder with the zone files, for the crates that people push. Without them every page has its own.
    /// `bot_key`: who says it is a bot.
    pub fn open(data: PathBuf, bot_key: Option<[u8; 16]>) -> Live {
        let (door, comes) = sync_channel(DOOR);
        let told = Arc::new(Mutex::new(Told::default()));
        let tell = told.clone();
        std::thread::spawn(move || run(&comes, &tell, data, bot_key));
        Live { door, told }
    }

    /// After the handshake. The stream belongs to the room from now on.
    pub fn enter(&self, stream: TcpStream, pass: Option<Pass>) {
        if let Ok(mut wire) = WebSocket::new(stream, false) {
            wire.keep(pass);
            let _ = self.door.try_send(Box::new(wire));
        }
    }

    pub fn stats(&self) -> String {
        let t = *self.told.lock().unwrap_or_else(|e| e.into_inner());
        let s = t.stats;
        format!(
            "{{\"people\":{},\"seconds\":{:.3},\"ticks\":{},\"work_ms\":{:.3},\"longest_tick_ms\":{:.3},\
             \"bytes_in\":{},\"bytes_out\":{},\"messages_in\":{},\"states_out\":{},\
             \"old\":{},\"refused\":{},\"leaps\":{},\"skipped\":{},\
             \"yards\":{},\"yard_steps\":{},\"moved\":{},\"crates_ms\":{:.3},\"longest_yard_ms\":{:.3},\
             \"crates_out\":{},\"held\":{}}}",
            s.people,
            t.up,
            s.ticks,
            t.work * 1000.0,
            t.longest * 1000.0,
            s.bytes_in,
            s.bytes_out,
            s.messages_in,
            s.states_out,
            s.old,
            s.refused,
            s.leaps,
            s.skipped,
            t.yards.yards,
            t.yards.steps,
            t.yards.moved,
            t.yards.work * 1000.0,
            t.yards.longest * 1000.0,
            t.yards.bytes_out,
            t.yards.held
        )
    }
}

/// What the world is called whose crates everybody shares.
const WORLD: &str = "world";

/// Whom one can be in this world, as one number. Without the file every page is let in, and with it only those that
/// have the same list.
fn heroes(data: &Path) -> u32 {
    let file = format!("{WORLD}.traits");
    match std::fs::read(data.join(&file)) {
        Ok(text) => net::heroes::print(net::heroes::names(&String::from_utf8_lossy(&text))),
        Err(e) => {
            println!("{file}: {e}. So pages with different heroes may see each other as somebody else.");
            0
        }
    }
}

fn run(
    comes: &Receiver<Box<dyn Wire>>,
    told: &Mutex<Told>,
    data: PathBuf,
    bot_key: Option<[u8; 16]>,
) {
    let (tick, start) = (Duration::from_millis(TICK_MS.into()), Instant::now());
    let mut room = Room::new();
    room.bot_key = bot_key;
    // Small, and nobody may come in before it is known.
    room.heroes = heroes(&data);
    let mut now = Told::default();
    let mut next = start;
    // It takes a second, and nobody waits for it.
    let (read, yards) = sync_channel(1);
    std::thread::spawn(move || {
        let _ =
            read.send(Yards::open(&data, WORLD).inspect_err(|e| println!("no shared crates: {e}")));
    });
    loop {
        // With nobody here it sleeps until somebody comes.
        if room.is_empty() {
            let Ok(wire) = comes.recv() else { return };
            room.enter(wire, start.elapsed().as_millis() as u32);
            next = Instant::now();
        }
        std::thread::sleep(next.saturating_duration_since(Instant::now()));
        // What was missed while the computer slept is not made up for.
        next = (next + tick).max(Instant::now());
        let began = Instant::now();
        let ms = start.elapsed().as_millis() as u32;
        if let Ok(Ok(yards)) = yards.try_recv() {
            yards.left_out.iter().for_each(|l| println!("{l}"));
            room.yards = Some(yards);
        }
        for wire in comes.try_iter() {
            room.enter(wire, ms);
        }
        if ENDS.load(Ordering::Relaxed) {
            room.close(ms);
        }
        room.go(ms);
        let took = began.elapsed().as_secs_f64();
        now.work += took;
        now.longest = now.longest.max(took);
        (now.stats, now.up) = (room.stats, start.elapsed().as_secs_f64());
        now.yards = room.yards.as_ref().map(|y| y.stats).unwrap_or_default();
        if now.stats.ticks.is_multiple_of(20) || room.is_empty() {
            *told.lock().unwrap_or_else(|e| e.into_inner()) = now;
            now.longest = 0.0;
        }
    }
}
