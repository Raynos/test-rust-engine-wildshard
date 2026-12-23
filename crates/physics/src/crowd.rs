//! Many on foot at once, as on a server: a step of all of them, on several threads.
//!
//! Everybody has their own scene of the triangles round them. So a walk is the same on any number of
//! threads, and the triangles are gathered only every few steps.

use crate::pool::{Here, Near, Pages};
use crate::scene::Scene;
use crate::walker::{Walker, Wish};
use std::cell::RefCell;
use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, RwLock};
use std::thread::JoinHandle;

/// Walkers that a thread takes at a time.
const GROUP: usize = 8;

pub struct One {
    pub walker: Walker,
    pub wish: Wish,
    /// The zones it may touch, seen from where its places are counted.
    pub near: Vec<Near>,
    scene: RefCell<Scene>,
}

impl One {
    pub fn new(walker: Walker, near: Vec<Near>) -> Self {
        Self {
            walker,
            wish: Wish::default(),
            near,
            scene: RefCell::default(),
        }
    }

    fn go(&mut self, pages: &Pages, dt: f32) {
        let here = Here {
            pages,
            scene: &self.scene,
        };
        self.walker.go_on(here, &self.near, self.wish, dt);
        self.wish.jump = false;
    }
}

type Group = [Option<One>; GROUP];

#[derive(Default)]
struct Round {
    number: u64,
    dt: f32,
    /// Threads that haven't finished it yet.
    busy: usize,
    stop: bool,
}

struct Shared {
    pages: RwLock<Pages>,
    groups: RwLock<Vec<Mutex<Group>>>,
    next: AtomicUsize,
    round: Mutex<Round>,
    start: Condvar,
    end: Condvar,
}

impl Shared {
    fn work(&self, dt: f32) {
        let (pages, groups) = (self.pages.read().unwrap(), self.groups.read().unwrap());
        while let Some(group) = groups.get(self.next.fetch_add(1, Relaxed)) {
            let mut group = group.lock().unwrap();
            group.iter_mut().flatten().for_each(|w| w.go(&pages, dt));
        }
    }

    fn help(&self) {
        let mut seen = 0;
        loop {
            let mut round = self.round.lock().unwrap();
            while round.number == seen && !round.stop {
                round = self.start.wait(round).unwrap();
            }
            if round.stop {
                return;
            }
            seen = round.number;
            let dt = round.dt;
            drop(round);
            let _done = Done(self);
            self.work(dt);
        }
    }
}

/// Says that a thread is done, also if it panicked.
struct Done<'a>(&'a Shared);
impl Drop for Done<'_> {
    fn drop(&mut self) {
        if let Ok(mut round) = self.0.round.lock() {
            round.busy -= 1;
            if round.busy == 0 {
                self.0.end.notify_one();
            }
        }
    }
}

pub struct Crowd {
    shared: Arc<Shared>,
    helpers: Vec<JoinHandle<()>>,
}

impl Crowd {
    /// `threads` in all, the caller's among them.
    pub fn new(pages: Pages, threads: usize) -> Self {
        let shared = Arc::new(Shared {
            pages: RwLock::new(pages),
            groups: RwLock::default(),
            next: AtomicUsize::new(0),
            round: Mutex::default(),
            start: Condvar::new(),
            end: Condvar::new(),
        });
        let helpers = (1..threads)
            .map(|_| {
                let shared = shared.clone();
                std::thread::spawn(move || shared.help())
            })
            .collect();
        Self { shared, helpers }
    }

    /// For loading between two steps.
    pub fn pages(&mut self) -> std::sync::RwLockWriteGuard<'_, Pages> {
        self.shared.pages.write().unwrap()
    }

    /// Puts somebody in, or out with `None`, at a number that the caller chooses. Numbers are places in a
    /// list: keep them low.
    pub fn put(&mut self, number: usize, one: Option<One>) {
        let mut groups = self.shared.groups.write().unwrap();
        while groups.len() <= number / GROUP {
            groups.push(Mutex::default());
        }
        groups[number / GROUP].get_mut().unwrap()[number % GROUP] = one;
    }

    /// Everybody, by number.
    pub fn each(&mut self, mut f: impl FnMut(usize, &mut One)) {
        let mut groups = self.shared.groups.write().unwrap();
        for (g, group) in groups.iter_mut().enumerate() {
            for (k, one) in group.get_mut().unwrap().iter_mut().enumerate() {
                if let Some(one) = one {
                    f(g * GROUP + k, one);
                }
            }
        }
    }

    /// All go on for `dt` seconds, each by its own wish. A jump counts once.
    pub fn step(&mut self, dt: f32) {
        self.shared.next.store(0, Relaxed);
        if !self.helpers.is_empty() {
            let mut round = self.shared.round.lock().unwrap();
            (round.number, round.dt, round.busy) = (round.number + 1, dt, self.helpers.len());
            self.shared.start.notify_all();
        }
        self.shared.work(dt);
        let mut round: MutexGuard<Round> = self.shared.round.lock().unwrap();
        while round.busy > 0 {
            round = self.shared.end.wait(round).unwrap();
        }
    }
}

impl Drop for Crowd {
    fn drop(&mut self) {
        if let Ok(mut round) = self.shared.round.lock() {
            round.stop = true;
        }
        self.shared.start.notify_all();
        for h in self.helpers.drain(..) {
            let _ = h.join();
        }
    }
}
