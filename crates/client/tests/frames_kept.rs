//! What the page keeps of its frames costs the same memory after a minute as after an hour, however often one asks.

use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::{Cell, RefCell};

use client::report::{self, Asked, Facts, Frames, Jobs, Now, frame, job};
use client::table::{Cells, PIECE, Table};

/// Knows the most memory that this thread ever had at once. WebAssembly's memory grows to that and never shrinks.
struct Counting;

thread_local! {
    static NOW: Cell<isize> = const { Cell::new(0) };
    static MOST: Cell<isize> = const { Cell::new(0) };
}

fn count(bytes: isize) {
    let now = NOW.get() + bytes;
    NOW.set(now);
    MOST.set(MOST.get().max(now));
}

// SAFETY: every call goes straight to the system allocator with the same arguments.
unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        count(layout.size() as isize);
        unsafe { System.alloc(layout) }
    }
    unsafe fn dealloc(&self, at: *mut u8, layout: Layout) {
        count(-(layout.size() as isize));
        unsafe { System.dealloc(at, layout) }
    }
}

#[global_allocator]
static ALLOCATOR: Counting = Counting;

/// Memory that knows which of its pieces were written: only those are real.
struct Promised {
    numbers: RefCell<Vec<f64>>,
    written: RefCell<Vec<bool>>,
}

impl Promised {
    fn new(numbers: usize) -> Promised {
        Promised {
            numbers: vec![0.0; numbers].into(),
            written: vec![false; numbers.div_ceil(PIECE)].into(),
        }
    }
    fn real_bytes(&self) -> usize {
        self.written.borrow().iter().filter(|w| **w).count() * PIECE * 8
    }
}

impl Cells for Promised {
    fn count(&self) -> usize {
        self.numbers.borrow().len()
    }
    fn put(&self, at: usize, v: f64) {
        self.numbers.borrow_mut()[at] = v;
        self.written.borrow_mut()[at / PIECE] = true;
    }
    fn read(&self, at: usize, out: &mut [f64]) {
        out.copy_from_slice(&self.numbers.borrow()[at..at + out.len()]);
    }
}

/// As the page makes it.
fn frames(rows: usize) -> Frames<Promised> {
    let table = Table(Promised::new(rows * frame::COLUMNS));
    table.touch();
    table
}

fn picture(n: usize) -> report::FrameRow {
    let mut row = [1.0; frame::COLUMNS];
    // One in a thousand comes late.
    row[frame::RAF] = (n + n / 1000) as f64 * 8.3;
    row
}

#[test]
fn the_table_is_as_large_after_200_000_pictures_as_after_1_000() {
    for rows in [frame::ROWS, frame::MOST_ROWS] {
        let table = frames(rows);
        let mut bytes = Vec::new();
        for n in 0..200_000 {
            table.put(n, &picture(n));
            if [999, 199_999].contains(&n) {
                bytes.push(table.0.real_bytes());
            }
        }
        assert_eq!(bytes[0], bytes[1], "{rows} rows");
        assert!(bytes[0] <= rows * frame::COLUMNS * 8 + PIECE * 8);
    }
    let usual = frame::ROWS * frame::COLUMNS * 8;
    assert!(usual < 1_500_000, "{usual} bytes for everybody who plays");
}

#[test]
fn asking_a_hundred_times_takes_no_more_memory_than_asking_once() {
    let (table, jobs) = (
        frames(frame::ROWS),
        Table(Promised::new(job::ROWS * job::COLUMNS)) as Jobs<Promised>,
    );
    let now = vec![0.0; Now::Count as usize];
    let (mut asked, mut n, mut most) = (Asked::default(), 0, Vec::new());
    for _ in 0..100 {
        for _ in 0..1000 {
            table.put(n, &picture(n));
            n += 1;
        }
        let first_frame = asked.read((&table, [0, n, n]), (&jobs, [0, 0, 0]));
        let facts = Facts {
            now: &now,
            first_frame,
            frames: &asked.frames,
            jobs: &asked.jobs,
            texts: &[],
            warnings: &[],
            time_origin: 0.0,
            hidden: 0,
            brief: true,
        };
        let text = report::results(&facts, &mut asked.sorted);
        let count = asked.frames.len();
        assert!(text.contains(&format!("\"first\":{},\"count\":{count}", n - count)));
        assert_eq!(count, n.min(frame::ROWS - 64));
        most.push(MOST.get());
    }
    // WebAssembly gets its memory in pieces of 64 kB.
    let grown = most[99] - most[0];
    assert!(grown < 65_536, "{grown} bytes more than after the first");
}
