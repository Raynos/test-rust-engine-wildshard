//! Bytes that other threads lay ready for the card, right where it can read them.
//!
//! On this sort of machine the card and the processor share their memory. So whoever makes something for
//! the card writes it into a buffer that the card copies from, and the drawing thread only says what goes
//! where: it never touches the bytes. The buffers are used again and again, since the system takes longer
//! to make one than to fill it.

use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError, RwLock};

use wgpu::*;

/// Buffers have one of these sizes, each twice the one before it. Larger ones are used only once.
const SMALLEST: u64 = 64 << 10;
const SIZES: usize = 7;
/// So many bytes all of them may have together. What finds no room lies in ordinary memory.
const ROOM: u64 = 96 << 20;

/// The buffers of one card.
pub(super) struct Dock {
    /// `Opened::id`.
    card: u64,
    device: Device,
    is_open: AtomicBool,
    /// Held by all who are writing into a buffer, and by nobody else but `close`.
    writing: RwLock<()>,
    /// By size: those that can be written into.
    free: [Mutex<Vec<Buffer>>; SIZES],
    /// Nobody wants what is in these any more. The card may still be reading it.
    back: Mutex<Vec<Buffer>>,
    /// In all buffers that there are.
    bytes: AtomicU64,
}

/// That of the card in use.
static NOW: Mutex<Option<Arc<Dock>>> = Mutex::new(None);

/// Nothing here is ever left half done.
fn held<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

fn place_for(len: u64) -> Option<usize> {
    (0..SIZES).find(|&i| len <= SMALLEST << i)
}

impl Dock {
    /// From now on everybody lays things here.
    pub fn open(card: u64, device: &Device) -> Arc<Dock> {
        let new = Dock::aside(card, device);
        let old = held(&NOW).replace(new.clone());
        drop(old);
        new
    }
    /// One that nobody else knows of.
    fn aside(card: u64, device: &Device) -> Arc<Dock> {
        Arc::new(Dock {
            card,
            device: device.clone(),
            is_open: AtomicBool::new(true),
            writing: RwLock::default(),
            free: Default::default(),
            back: Mutex::default(),
            bytes: AtomicU64::new(0),
        })
    }

    /// The card is lost, so nobody begins to write any more. Another one may be in use already. This waits
    /// for nobody, since the card says so in the middle of its work.
    pub fn shut(&self) {
        self.is_open.store(false, Ordering::SeqCst);
        let old = held(&NOW).take_if(|d| d.card == self.card);
        drop(old);
    }
    /// Has to come before the card is destroyed: wgpu doesn't bear that somebody still writes into one of
    /// its buffers then. So this waits for those who do, and gives all buffers back.
    pub fn close(&self) {
        self.shut();
        drop(self.writing.write().unwrap_or_else(PoisonError::into_inner));
        for list in self.free.iter().chain([&self.back]) {
            let all = std::mem::take(&mut *held(list));
            drop(all);
        }
    }
    fn is_open(&self) -> bool {
        self.is_open.load(Ordering::SeqCst)
    }

    /// A buffer that can be written into. None: there is no room for more.
    fn buffer(&self, len: u64) -> Option<Buffer> {
        let place = place_for(len);
        if let Some(b) = place.and_then(|i| held(&self.free[i]).pop()) {
            return Some(b);
        }
        let size = place.map_or(len, |i| SMALLEST << i);
        while self.bytes.load(Ordering::Relaxed) + size > ROOM {
            // Those of other sizes that nobody uses make room.
            let other = self.free.iter().rev().find_map(|f| held(f).pop())?;
            self.forget(&other);
        }
        self.bytes.fetch_add(size, Ordering::Relaxed);
        Some(self.device.create_buffer(&BufferDescriptor {
            label: Some("dock"),
            size,
            usage: BufferUsages::MAP_WRITE | BufferUsages::COPY_SRC,
            mapped_at_creation: true,
        }))
    }
    fn forget(&self, b: &Buffer) {
        self.bytes.fetch_sub(b.size(), Ordering::Relaxed);
    }

    fn lay(self: &Arc<Self>, bytes: &[u8]) -> Option<Docked> {
        let len = bytes.len() as u64;
        // Copies go by whole words.
        if len == 0 || !len.is_multiple_of(COPY_BUFFER_ALIGNMENT) {
            return None;
        }
        // Whoever closes this waits until it is done.
        let _writing = self.writing.read().unwrap_or_else(PoisonError::into_inner);
        if !self.is_open() {
            return None;
        }
        let buffer = self.buffer(len)?;
        match buffer.get_mapped_range_mut(..len) {
            Ok(mut to) => to.copy_from_slice(bytes),
            Err(_) => {
                self.forget(&buffer);
                return None; // the card has just gone
            }
        }
        buffer.unmap();
        Some(Docked {
            buffer,
            dock: self.clone(),
        })
    }

    /// Those whose bytes nobody wants any more. All copies from them are on their way to the card by now,
    /// or will be with what is submitted next.
    pub fn done_with(&self) -> Vec<Buffer> {
        std::mem::take(&mut *held(&self.back))
    }
    /// They can be written into again once the card has done `copies`.
    pub fn recall(self: &Arc<Self>, copies: &CommandEncoder, all: Vec<Buffer>) {
        for b in all {
            // Weak: the card holds this until it is done, and the dock holds the card.
            let (dock, own) = (Arc::downgrade(self), b.clone());
            copies.map_buffer_on_submit(&b, MapMode::Write, .., move |said| {
                if let (Ok(()), Some(dock)) = (said, dock.upgrade()) {
                    dock.can_be_used(own);
                }
            });
        }
    }
    fn can_be_used(&self, b: Buffer) {
        match place_for(b.size()).filter(|_| self.is_open()) {
            Some(i) => held(&self.free[i]).push(b),
            None => self.forget(&b),
        }
    }
}

/// A buffer that waits to be copied from. When this goes, the buffer goes back.
pub(super) struct Docked {
    buffer: Buffer,
    dock: Arc<Dock>,
}
impl Docked {
    /// Nothing if it lies with another card, which is gone then.
    pub fn buffer(&self, card: u64) -> Option<&Buffer> {
        (self.dock.card == card).then_some(&self.buffer)
    }
}
impl Drop for Docked {
    fn drop(&mut self) {
        match place_for(self.buffer.size()).is_some() && self.dock.is_open() {
            true => held(&self.dock.back).push(self.buffer.clone()),
            false => self.dock.forget(&self.buffer),
        }
    }
}

pub(super) enum Place {
    Docked(Docked),
    Here(Vec<u8>),
}

/// Bytes that lie ready for the card. Any thread can make them, and they can go to another.
pub struct Load {
    pub(super) at: Place,
    len: usize,
}
impl Load {
    /// Copies them to where the card can read them, or into ordinary memory if there is no card, or no room.
    pub fn new(bytes: &[u8]) -> Load {
        let dock = held(&NOW).clone();
        Load::with(dock.as_ref(), bytes)
    }
    fn with(dock: Option<&Arc<Dock>>, bytes: &[u8]) -> Load {
        match dock.and_then(|d| d.lay(bytes)) {
            Some(d) => Load {
                at: Place::Docked(d),
                len: bytes.len(),
            },
            None => Load::here(bytes.to_vec()),
        }
    }
    /// They stay in ordinary memory.
    pub fn here(bytes: Vec<u8>) -> Load {
        Load {
            len: bytes.len(),
            at: Place::Here(bytes),
        }
    }
    /// How many bytes.
    pub fn length(&self) -> u32 {
        self.len as u32
    }
}

/// On a card that only pretends: wgpu's own `noop`, which does copy from buffer to buffer.
#[cfg(test)]
mod tests {
    use std::cell::{Cell, RefCell};
    use std::rc::Rc;
    use std::sync::mpsc::channel;

    use super::super::{Opened, Writes};
    use super::*;

    const PAGE: usize = 16 << 10;

    /// Its dock is its own: tests run beside each other, and there is only one `NOW`.
    fn card(id: u64) -> Opened {
        let mut d = InstanceDescriptor::new_without_display_handle();
        d.backends = Backends::NOOP;
        d.backend_options.noop.enable = true;
        let found = Instance::new(d).request_adapter(&Default::default());
        let found = pollster::block_on(found).expect("it always pretends");
        let opened = pollster::block_on(found.request_device(&Default::default()));
        let (device, queue) = opened.expect("a card");
        Opened {
            id,
            queue,
            open: Rc::new(Cell::new(0)),
            scopes: Rc::default(),
            writes: Rc::new(RefCell::new(Writes::new(&device))),
            dock: Dock::aside(id, &device),
            device,
        }
    }
    fn pool(of: &Opened, pages: usize) -> Buffer {
        of.device.create_buffer(&BufferDescriptor {
            label: None,
            size: (pages * PAGE) as u64,
            usage: BufferUsages::COPY_DST | BufferUsages::COPY_SRC,
            mapped_at_creation: false,
        })
    }
    fn wait(of: &Opened) {
        let all = PollType::Wait {
            submission_index: None,
            timeout: None,
        };
        of.device.poll(all).expect("it is done at once");
    }
    /// The first byte of each page, if all others are the same.
    fn seen(of: &Opened, pool: &Buffer) -> Vec<Option<u8>> {
        let read = of.device.create_buffer(&BufferDescriptor {
            label: None,
            size: pool.size(),
            usage: BufferUsages::COPY_DST | BufferUsages::MAP_READ,
            mapped_at_creation: false,
        });
        let mut e = of.encoder();
        e.copy_buffer_to_buffer(pool, 0, &read, 0, pool.size());
        of.submit([e.finish()].into_iter());
        read.map_async(MapMode::Read, .., |said| said.expect("it can be read"));
        wait(of);
        let bytes = read.get_mapped_range(..).expect("it can be read");
        let pages = bytes.chunks(PAGE);
        pages
            .map(|p| p.iter().all(|b| *b == p[0]).then_some(p[0]))
            .collect()
    }
    fn free(d: &Dock) -> usize {
        d.free.iter().map(|f| held(f).len()).sum()
    }

    /// What four threads lay ready goes where the drawing thread says and in its order, between its own
    /// writes. The same few buffers do for all of it.
    #[test]
    fn copies_go_in_order_from_a_few_buffers() {
        let of = card(1);
        let pool = pool(&of, 8);
        let (to, from) = channel();
        for me in 0..4u8 {
            let (to, dock) = (to.clone(), of.dock.clone());
            std::thread::spawn(move || {
                for n in 0..50u8 {
                    let bytes = [vec![me; PAGE], vec![100 + n; PAGE]].concat();
                    to.send((me, n, Load::with(Some(&dock), &bytes))).unwrap();
                }
            });
        }
        drop(to);
        let mut most = 0;
        for (me, n, load) in from {
            assert!(matches!(load.at, Place::Docked(_)));
            let at = |page: usize| (page * PAGE) as u64;
            let own = [vec![200; PAGE], vec![201; PAGE]].concat();
            // Before, and after: the last one counts.
            of.write_buffer(&pool, at(0), &own);
            of.copy_load(&pool, at(me as usize), &load, PAGE..2 * PAGE);
            of.copy_load(&pool, at(4 + me as usize), &load, 0..PAGE);
            of.write_buffer(&pool, at(1), &own[PAGE..]);
            drop(load);
            of.submit([].into_iter());
            wait(&of);
            let seen = seen(&of, &pool);
            assert_eq!(seen[1], Some(201));
            assert_eq!(seen[4 + me as usize], Some(me));
            if me != 1 {
                assert_eq!(seen[me as usize], Some(100 + n));
            }
            most = most.max(of.dock.bytes.load(Ordering::Relaxed));
        }
        // 200 answers of 32 KB. All could lie here at once, if the threads were much faster.
        assert_eq!(free(&of.dock) as u64 * SMALLEST, most);
    }

    /// A zone is let go when half of an answer has been copied. The buffer isn't written into again before
    /// the card has done those copies.
    #[test]
    fn what_was_let_go_comes_back_after_its_copies() {
        let of = card(2);
        let pool = pool(&of, 3);
        let old = Load::with(Some(&of.dock), &vec![7; 2 * PAGE]);
        of.copy_load(&pool, 0, &old, 0..PAGE);
        drop(old);
        assert_eq!(free(&of.dock), 0, "a copy from it still waits");
        // So this gets another one.
        let new = Load::with(Some(&of.dock), &vec![8; PAGE]);
        of.copy_load(&pool, PAGE as u64, &new, 0..PAGE);
        // Nobody ever wants these: they were on their way when the zone went.
        let late: Vec<Load> = (0..5)
            .map(|_| Load::with(Some(&of.dock), &vec![9; PAGE]))
            .collect();
        drop((new, late));
        assert_eq!(seen(&of, &pool), [Some(7), Some(8), Some(0)]);
        of.submit([].into_iter());
        wait(&of);
        assert_eq!(free(&of.dock), 7, "all are here again");
        let made = of.dock.bytes.load(Ordering::Relaxed);
        for n in 10..40 {
            let load = Load::with(Some(&of.dock), &vec![n; PAGE]);
            of.copy_load(&pool, 2 * PAGE as u64, &load, 0..PAGE);
            drop(load);
            assert_eq!(seen(&of, &pool)[2], Some(n));
        }
        assert_eq!(of.dock.bytes.load(Ordering::Relaxed), made, "no new ones");
    }

    /// No room, an odd length, or more than the largest size: it still gets there.
    #[test]
    fn what_has_no_place_goes_the_old_way() {
        let of = card(3);
        let large = Load::with(Some(&of.dock), &vec![1; (SMALLEST << SIZES) as usize]);
        assert!(matches!(large.at, Place::Docked(_)));
        drop(large);
        assert_eq!(of.dock.bytes.load(Ordering::Relaxed), 0, "used only once");
        of.dock.bytes.store(ROOM, Ordering::Relaxed);
        let pool = pool(&of, 2);
        for (n, dock) in [(3, Some(&of.dock)), (4, None)] {
            let load = Load::with(dock, &vec![n; PAGE]);
            assert!(matches!(load.at, Place::Here(_)));
            of.copy_load(&pool, (n as usize - 3) as u64 * PAGE as u64, &load, 0..PAGE);
        }
        assert_eq!(seen(&of, &pool), [Some(3), Some(4)]);
        assert!(matches!(
            Load::with(Some(&of.dock), &[1, 2, 3]).at,
            Place::Here(_)
        ));
    }

    /// The card is lost while threads lay things ready for it. What lies there is worth nothing to the next
    /// card, and says so by not being copied.
    /// A card that is lost by itself says so on whichever thread notices, maybe while others write.
    #[test]
    fn a_card_that_is_lost_waits_for_nobody() {
        let of = card(6);
        let old = Load::with(Some(&of.dock), &vec![1; PAGE]);
        let writing = of.dock.writing.read().unwrap();
        of.dock.shut();
        drop(writing);
        let new = Load::with(Some(&of.dock), &vec![1; PAGE]);
        assert!(matches!(new.at, Place::Here(_)));
        drop(old);
        assert!(held(&of.dock.back).is_empty());
        of.dock.close();
        of.device.destroy();
    }

    #[test]
    fn a_lost_card_takes_its_dock_with_it() {
        for round in 0..20 {
            let of = card(4);
            let next = card(5);
            let pool = pool(&next, 1);
            let old = Load::with(Some(&of.dock), &vec![1; PAGE]);
            let threads: Vec<_> = (0..3u8)
                .map(|n| {
                    let dock = of.dock.clone();
                    std::thread::spawn(move || {
                        let lay = |_| Load::with(Some(&dock), &vec![n; 12 * PAGE]);
                        (0..100).map(lay).collect::<Vec<_>>()
                    })
                })
                .collect();
            std::thread::sleep(std::time::Duration::from_micros(round * 100));
            of.dock.close();
            of.device.destroy();
            let _ = of.device.poll(PollType::Poll);
            for t in threads {
                for load in t.join().expect("nobody writes where nothing is") {
                    if let Place::Here(bytes) = &load.at {
                        assert_eq!(bytes.len(), 12 * PAGE, "it is whole");
                    }
                }
            }
            assert!(matches!(
                Load::with(Some(&of.dock), &[0; PAGE]).at,
                Place::Here(_)
            ));
            // The old card's goes nowhere, and what is made now gets there.
            next.copy_load(&pool, 0, &old, 0..PAGE);
            assert_eq!(seen(&next, &pool), [Some(0)]);
            let new = Load::with(Some(&next.dock), &vec![2; PAGE]);
            next.copy_load(&pool, 0, &new, 0..PAGE);
            next.copy_load(&pool, 0, &old, 0..PAGE);
            assert_eq!(seen(&next, &pool), [Some(2)]);
            drop(old);
            assert_eq!(free(&of.dock), 0);
            assert!(held(&of.dock.back).is_empty());
        }
    }
}
