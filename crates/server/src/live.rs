//! The thread that owns the [`Room`], and the way into it for whoever comes by the page's own address.

use crate::room::{Room, Stats};
use crate::wire::{WebSocket, Wire};
use net::TICK_MS;
use std::net::TcpStream;
use std::sync::mpsc::{Receiver, SyncSender, sync_channel};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

/// Where a page asks for its WebSocket. With `/stats` behind it: how the server does.
pub const PATH: &str = "/live";
/// Whoever comes while so many wait at the door has to come again.
const DOOR: usize = 256;

#[derive(Clone, Copy, Debug, Default)]
struct Told {
    stats: Stats,
    /// Seconds since the start, of the thread's work in all, and the longest tick of the last second.
    up: f64,
    work: f64,
    longest: f64,
}

pub struct Live {
    door: SyncSender<Box<dyn Wire>>,
    told: Arc<Mutex<Told>>,
}

impl Default for Live {
    fn default() -> Self {
        Self::open()
    }
}

impl Live {
    pub fn open() -> Live {
        let (door, comes) = sync_channel(DOOR);
        let told = Arc::new(Mutex::new(Told::default()));
        let tell = told.clone();
        std::thread::spawn(move || run(&comes, &tell));
        Live { door, told }
    }

    /// After the handshake. The stream belongs to the room from now on.
    pub fn enter(&self, stream: TcpStream) {
        if let Ok(wire) = WebSocket::new(stream, false) {
            let _ = self.door.try_send(Box::new(wire));
        }
    }

    pub fn stats(&self) -> String {
        let t = *self.told.lock().unwrap_or_else(|e| e.into_inner());
        let s = t.stats;
        format!(
            "{{\"people\":{},\"seconds\":{:.3},\"ticks\":{},\"work_ms\":{:.3},\"longest_tick_ms\":{:.3},\
             \"bytes_in\":{},\"bytes_out\":{},\"messages_in\":{},\"states_out\":{},\
             \"old\":{},\"refused\":{},\"leaps\":{},\"skipped\":{}}}",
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
            s.skipped
        )
    }
}

fn run(comes: &Receiver<Box<dyn Wire>>, told: &Mutex<Told>) {
    let (tick, start) = (Duration::from_millis(TICK_MS.into()), Instant::now());
    let mut room = Room::new();
    let mut now = Told::default();
    let mut next = start;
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
        for wire in comes.try_iter() {
            room.enter(wire, ms);
        }
        room.go(ms);
        let took = began.elapsed().as_secs_f64();
        now.work += took;
        now.longest = now.longest.max(took);
        (now.stats, now.up) = (room.stats, start.elapsed().as_secs_f64());
        if now.stats.ticks.is_multiple_of(20) || room.is_empty() {
            *told.lock().unwrap_or_else(|e| e.into_inner()) = now;
            now.longest = 0.0;
        }
    }
}
