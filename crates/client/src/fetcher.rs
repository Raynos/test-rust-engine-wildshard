//! Fetches the pieces of all zones' files, in the order that `order` says. Only the first loading
//! worker does that, for all of them, so that no two requests get in each other's way. It also
//! writes them to disk, and tells the worker that has the zone where they lie. What can't go to
//! disk goes to that worker as it is.

use std::cell::{Cell, OnceCell, Ref, RefCell};
use std::collections::{BTreeMap, BTreeSet};
use std::collections::btree_map::Entry;
use std::rc::Rc;

use gpu::js::{get, message, now_ms, obj, set};
use js_sys::{Array, Float32Array, Float64Array, Uint8Array, Uint32Array};
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::{JsFuture, spawn_local};
use web_sys::{
    DedicatedWorkerGlobalScope, MessageEvent, MessagePort, ReadableStreamDefaultReader, Response,
};

use crate::hands::{Hands, Split};
use crate::kept::{FRONT, Keeper, MOST};
use crate::openings::{FAR_MOST, Openings};
use crate::order::{Cutter, Fetch, Line, Piece, cell_of};
use crate::spots::Spots;
use crate::pause::{self, Pause};
use crate::shelf::Id;
use crate::stash::Stash;
use crate::steps::{Steps, Watch, let_go, part_in, sleep};
use crate::tally::{Limit, Tally, Why};

/// What a worker says to the fetcher, as the first thing in a list. A kind comes next.
pub mod says {
    /// Address, where the zone's models stand (`Spots`) or null, the pieces, and which of them the worker has in memory. Without
    /// pieces the worker has the whole file already. Then perhaps a byte of the file and what begins there: the start
    /// of a piece, which came along with the front.
    pub const ADD: u32 = 0;
    /// How soon, and then pieces.
    pub const WANT: u32 = 1;
    /// A piece that isn't what it should be, and its place on disk or -1.
    pub const DAMAGED: u32 = 2;
    /// Pieces that had to go from memory.
    pub const GONE: u32 = 3;
    /// Pieces that the streamer has just had.
    pub const USED: u32 = 4;
    /// The number and the bytes of a piece that the worker has fetched itself.
    pub const KEEP: u32 = 5;
    /// Asks for `tells::PLACES`. With `true` behind the kind, the worker can't read the disk.
    pub const WHERE: u32 = 6;
    /// Here it's a block in place of a kind: nobody reads there any more.
    pub const RESTED: u32 = 7;
    /// 1 for its tables, and requests and bytes that the worker made itself since it last said so.
    /// The kind after the last one is the world file.
    pub const LOADED: u32 = 8;
    /// The zone couldn't be opened.
    pub const FAILED: u32 = 9;
    /// The server has asked this worker for a pause. The seconds that it asks for or 0, and the address.
    pub const REFUSED: u32 = 10;
    /// This worker is there again (`rest`) and has its kinds from here on. In place of a kind 0, and then the kinds of
    /// all workers that the drawing worker knows to be open. It comes before anything that it wants: see `hands`.
    pub const HERE: u32 = 11;
}

/// What the fetcher says to a worker.
pub mod tells {
    /// Kind, pieces, their places on disk or -1, their lengths, and the bytes of those without a
    /// place, one after another.
    pub const CAME: u32 = 0;
    /// Kind and piece. It came damaged too often, or it is detail of a zone that is too far away.
    pub const BROKEN: u32 = 1;
    /// Kind, and as with `CAME` everything of it that is on disk. Who can't read the disk gets only
    /// the front and the tables, as bytes.
    pub const PLACES: u32 = 2;
    /// A block, and then kinds, pieces and new places or -1. The worker answers `RESTED`.
    pub const LEFT: u32 = 3;
    /// In place of a kind 1: the visit has downloaded too much, so nobody loads anything. 0: go on.
    pub const STOPPED: u32 = 4;
    /// A kind to open, and 1 if its fields of plants wait until `PLANTS`. The worker says that it's done with `ADD`
    /// or `FAILED`.
    pub const OPEN: u32 = 5;
    /// One can fly, so the plants of the zones that were opened without them may come.
    pub const PLANTS: u32 = 6;
    /// In place of a kind 1: the server has asked for a pause, so nobody asks for anything new. What is under way comes
    /// to its end. 0: go on.
    pub const PAUSED: u32 = 7;
    /// In place of a kind a worker, which is there again. Only to the first one, which had its kinds meanwhile.
    pub const BACK: u32 = 8;
}
/// While the server has asked for a pause, the page hears that somebody is awake each time it's so many seconds.
const AWAKE: f64 = 1.0;
/// Seconds after which the other zones open although one can't fly yet.
const ALONE: f64 = 30.0;
/// For so many seconds at most the first view goes before everything that is loaded ahead.
const FIRST_VIEW: f64 = 30.0;
/// And for so many at most each request is for what the first picture lacks and hardly anything else.
const SHARPENS: f64 = 60.0;
/// Metres the camera has to move before what lies ahead is sorted anew.
const MOVED: f32 = 50.0;
/// More than this between two looks, in metres, was no flight: somebody has put the camera elsewhere.
const JUMP: f32 = 2_500.0;
/// For so many seconds at most zones that are being opened keep the line for themselves.
const OPENING: f64 = 10.0;
/// Without a byte for so long a request is given up and made again.
const SILENT_MS: i32 = 15_000;
/// While none of the requests brings anything: how long the first and the second time.
const ALL_SILENT_MS: [i32; 2] = [5_000, 10_000];
/// Seconds. The quickest answer in that time says how far away the server is.
const LATELY: f64 = 10.0;
/// Between two times that the list of what is on disk is written down, in milliseconds: so much is lost when somebody loads
/// the page again. And every so often the disk is told to hold it for good, which takes longer.
const SAVE_MS: i32 = 500;
const FOR_GOOD: u32 = 6;
/// Between two blocks that are copied into a new store, in milliseconds: nobody should wait for that.
const COPY_MS: i32 = 100;
/// Bytes of pieces that wait in memory for a free block.
const HOMELESS: usize = 8 << 20;
/// Numbers for a piece on its way between workers.
const PIECE: usize = 8;

pub fn pieces_out(list: &[Piece]) -> Float64Array {
    let numbers = list.iter().flat_map(|p| {
        let [x, y, z, r] = p.ball.map(f64::from);
        let first = p.first as u8 as f64;
        [p.at as f64, p.len as f64, x, y, z, r, p.error as f64, first]
    });
    Float64Array::from(&numbers.collect::<Vec<f64>>()[..])
}

fn pieces_in(list: &Float64Array) -> Vec<Piece> {
    let numbers = list.to_vec();
    let piece = |p: &[f64; PIECE]| Piece {
        at: p[0] as u64,
        len: p[1] as u32,
        ball: [p[2], p[3], p[4], p[5]].map(|v| v as f32),
        error: p[6] as f32,
        first: p[7] != 0.0,
    };
    numbers.as_chunks().0.iter().map(piece).collect()
}

/// Number and bytes of a piece, and whether somebody waits for it.
type Came = (u32, Vec<u8>, bool);

/// Pieces on their way to a worker: number, place on disk and bytes.
#[derive(Default)]
struct Parcel {
    pieces: Vec<u32>,
    places: Vec<f64>,
    lens: Vec<u32>,
    bytes: Vec<u8>,
}

impl Parcel {
    fn add(&mut self, piece: u32, place: Option<u64>, len: u32) {
        self.pieces.push(piece);
        self.places.push(place.map_or(-1.0, |p| p as f64));
        self.lens.push(len);
    }
    fn send(&self, to: &MessagePort, what: u32, kind: usize) {
        let all = Array::of5(
            &what.into(),
            &(kind as u32).into(),
            &Uint32Array::from(&self.pieces[..]),
            &Float64Array::from(&self.places[..]),
            &Uint32Array::from(&self.lens[..]),
        );
        let bytes = Uint8Array::from(&self.bytes[..]);
        all.push(&bytes);
        let _ = to.post_message_with_transferable(&all, &Array::of1(&bytes.buffer()));
    }
}

const SHORT: &str = "the answer ends too early";

/// Why a request brought less than it should.
enum Ended {
    /// All requests were silent, and it is too early to call that a failure.
    Lost,
    /// The server has another file now or none, or it sends no parts. And how many bytes may have come.
    Other(String, u64),
    /// The answer ended as if all were well, before all of it was there.
    Short,
    /// The server wants a pause, of so many seconds or 0 if it doesn't say.
    Refused(f64),
    Broke(String),
}

impl<T: Into<String>> From<T> for Ended {
    fn from(why: T) -> Ended {
        Ended::Broke(why.into())
    }
}

#[derive(Clone, Default)]
struct Source {
    url: String,
}

pub struct Fetcher {
    scope: DedicatedWorkerGlobalScope,
    steps: Steps,
    line: RefCell<Line>,
    tally: RefCell<Tally>,
    keeper: RefCell<Keeper>,
    /// Where pieces are kept beside that, if there is no disk.
    stash: Option<Stash>,
    /// Blocks that are to be empty, and a bit for each worker that may still read there.
    resting: RefCell<Vec<(usize, u32)>>,
    /// By worker: it can't read the disk, though this one can.
    blind: RefCell<Vec<bool>>,
    sources: RefCell<Vec<Source>>,
    /// By kind of zone: where it stands, in metres from the middle of the world.
    places: Vec<Vec<[f32; 3]>>,
    /// The ways to the workers. Each has every so-many-th zone.
    workers: Vec<RefCell<MessagePort>>,
    /// Who has ended for lack of work. The first one has their kinds then.
    /// The first loader asks it too, before it gives kinds back.
    pub hands: Rc<Hands>,
    split: Split,
    /// What a worker has to know of the world's files, for one that takes over from another.
    files: JsValue,
    openings: RefCell<Openings>,
    /// The zones round the start are open. Before that only their coarse looks are loaded ahead.
    begun: Cell<bool>,
    /// What came while no block was free. Whoever waited for it has it, and it goes to the disk as soon as one is.
    homeless: RefCell<Vec<(Id, Vec<u8>)>>,
    /// How often the list was written down, and when that was, in milliseconds.
    saves: Cell<u32>,
    saved: Cell<f64>,
    /// The page was told of zones that wait for long.
    is_late: Cell<bool>,
    /// See `keep_again`.
    is_copying: Cell<bool>,
    /// The camera and its speed, and where it was when `order` was last told.
    eye: Cell<([f32; 3], f32)>,
    /// Until when the first view goes first, in seconds. None: nobody has said yet where the camera is.
    view_until: Cell<Option<f64>>,
    /// Until when somebody waits for the first picture to get sharp.
    sharp_until: Cell<Option<f64>>,
    /// All that PLAY waits for was here once. After that nobody waits for a zone further out.
    all_came: Cell<bool>,
    /// So many zones were open in the last picture that stood still, see `look_from`.
    still: Cell<u32>,
    /// Since when the first zone is open, while the other zones wait for the one at the start.
    alone_from: Cell<Option<f64>>,
    /// When it was last said, in seconds.
    looked: Cell<Option<f64>>,
    /// Metres a second, east and south.
    way: Cell<[f32; 2]>,
    aimed: Cell<Option<[f32; 3]>>,
    /// Bytes since the last look at the clock, and when that was. Only while something comes.
    came: Cell<f64>,
    since: Cell<f64>,
    running: Cell<u32>,
    /// Kinds of which the page knows that a piece can't be read. Once for each is enough.
    unread: RefCell<BTreeSet<usize>>,
    /// The loading screen was told that the line broke.
    broke: Cell<bool>,
    /// By kind, the start of a piece that is here already: see `says::ADD`.
    ahead: RefCell<BTreeMap<usize, (u64, Vec<u8>)>>,
    /// When answers began of late, and how many seconds each took to.
    answers: RefCell<Vec<[f64; 2]>>,
    /// Counts what comes, and how often in a row all requests were lost at once, and when last.
    beats: Rc<Cell<u32>>,
    lost: Cell<(usize, f64)>,
    /// The drawing worker has said where the camera is, so it listens.
    heard: Cell<bool>,
    /// Zones right beside the camera that aren't open yet, as it was last told.
    beside: Cell<usize>,
    /// Bytes that were still to come when the loading screen was last told.
    told: Cell<u64>,
    /// Nobody may load anything just now.
    is_stopped: Cell<bool>,
    /// The server has asked for a pause.
    pause: RefCell<Pause>,
}

impl Fetcher {
    pub fn start(
        scope: DedicatedWorkerGlobalScope,
        steps: Steps,
        places: Vec<Vec<[f32; 3]>>,
        workers: Vec<MessagePort>,
        (keeper, stash): (Keeper, Option<Stash>),
        tally: Tally,
        (first, files, split, [gap, way], [gently, along]): (&[u32], JsValue, Split, [Option<f64>; 2], [bool; 2]),
    ) -> Rc<Fetcher> {
        let kinds = places.len();
        let mut line = Line::new(kinds);
        first.iter().for_each(|&k| line.opens(k as usize, true));
        // Beside the fronts only coarse looks come: see `has_opened`.
        line.open_first(f64::INFINITY);
        line.sharpens(true);
        line.gently(gently);
        let way = way.unwrap_or(0.0) as u32;
        line.holds_at_most(crate::params::on_the_way(way)[1]);
        line.takes_along(along);
        line.set_left(tally.left());
        line.set_room(keeper.room());
        if let Some(kb) = gap {
            line.set_gap((kb as u64) << 10);
        }
        let mut openings = Openings::new(&places, first, split.clone());
        if way > 0 {
            openings.one_by_one();
        }
        if !first.is_empty() {
            openings.alone();
        }
        openings.all_fit((0..kinds).map(|k| tally.size(k)).sum::<u64>() <= MOST);
        let fetcher = Rc::new(Fetcher {
            scope,
            steps,
            openings: RefCell::new(openings),
            line: RefCell::new(line),
            tally: RefCell::new(tally),
            keeper: RefCell::new(keeper),
            stash,
            resting: RefCell::default(),
            blind: RefCell::new(vec![false; workers.len()]),
            sources: RefCell::new(vec![Source::default(); kinds]),
            places,
            hands: Rc::new(Hands::new(split.clone())),
            split,
            workers: workers.into_iter().map(RefCell::new).collect(),
            files,
            begun: Cell::new(false),
            homeless: RefCell::default(),
            saves: Cell::new(0),
            saved: Cell::new(now_ms()),
            is_late: Cell::new(false),
            is_copying: Cell::new(false),
            eye: Cell::new(([0.0; 3], 0.0)),
            view_until: Cell::new(None),
            sharp_until: Cell::new(None),
            all_came: Cell::new(false),
            still: Cell::new(0),
            alone_from: Cell::new(None),
            looked: Cell::new(None),
            way: Cell::default(),
            aimed: Cell::new(None),
            came: Cell::new(0.0),
            since: Cell::new(0.0),
            running: Cell::new(0),
            unread: RefCell::default(),
            broke: Cell::new(false),
            ahead: RefCell::default(),
            answers: RefCell::default(),
            beats: Rc::default(),
            lost: Cell::default(),
            heard: Cell::new(false),
            beside: Cell::new(0),
            told: Cell::new(0),
            is_stopped: Cell::default(),
            pause: RefCell::default(),
        });
        for (w, port) in fetcher.workers.iter().enumerate() {
            fetcher.listen(w, &port.borrow());
        }
        fetcher.make_room(&mut fetcher.line.borrow_mut());
        let f = fetcher.clone();
        fetcher.steps.when_more(move || {
            f.tally.borrow_mut().keep_going();
            f.tell_stopped(false);
            {
                let (mut line, tally) = (f.line.borrow_mut(), f.tally.borrow());
                line.set_limit(tally.limit());
                line.set_left(tally.left());
            }
            f.aimed.set(None);
            f.pump();
        });
        let f = fetcher.clone();
        fetcher
            .steps
            .when_afresh(move || spawn_local(f.clone().keep_again()));
        let f = fetcher.clone();
        let online = Closure::<dyn FnMut()>::new(move || {
            f.line.borrow_mut().try_now();
            f.pump();
        });
        let _ = fetcher
            .scope
            .add_event_listener_with_callback("online", online.as_ref().unchecked_ref());
        online.forget(); // lives as long as the worker
        let f = fetcher.clone();
        let save = Closure::<dyn FnMut()>::new(move || f.save()).into_js_value();
        let _ = fetcher
            .scope
            .set_interval_with_callback_and_timeout_and_arguments_0(save.unchecked_ref(), SAVE_MS);
        // The zone at the start has the line for itself: see `Openings`.
        fetcher.open_ahead();
        fetcher
    }

    fn listen(self: &Rc<Self>, w: usize, port: &MessagePort) {
        let f = self.clone();
        let hear = Closure::<dyn FnMut(MessageEvent)>::new(move |e: MessageEvent| {
            f.hear(w, &e.data().unchecked_into());
        });
        port.set_onmessage(Some(hear.as_ref().unchecked_ref()));
        hear.forget(); // lives as long as the worker
    }

    /// Whether the other workers could end: nothing is on its way, and what they had in memory is on disk.
    pub fn may_rest(&self) -> bool {
        let openings = self.openings.borrow();
        let is_quiet = self.begun.get() && !openings.holds() && !openings.is_busy();
        let is_free = !self.is_stopped.get() && !self.pause.borrow().is_on();
        let is_idle = self.keeper.borrow().is_on_disk() && self.line.borrow().is_idle();
        is_quiet && is_free && is_idle && self.is_all_kept()
    }

    /// Whether all that is here is on disk. When that is full, a piece may be only in the memory of the worker that
    /// has its zone, and would have to come once more.
    fn is_all_kept(&self) -> bool {
        let (line, keeper) = (self.line.borrow(), self.keeper.borrow());
        let is_kept = |kind: usize, i: usize| {
            !line.is_here(kind, i) || keeper.find((kind as u32, i as u32)).is_some()
        };
        let mut others = (0..self.places.len()).filter(|&k| self.split.of(k) != 0);
        others.all(|k| (0..line.pieces(k).len()).all(|i| is_kept(k, i)))
    }

    /// The other workers have ended, and this one does their work. `open`: the kinds of all workers that the drawing
    /// worker knows to be open.
    pub fn does_all(self: &Rc<Self>, open: &[u32]) {
        (1..self.workers.len()).for_each(|w| self.has_no_worker(w, open));
        self.pump();
    }

    /// The same for one that has died, and may have been in the middle of something.
    pub fn does_for(self: &Rc<Self>, w: usize, open: &[u32]) {
        if (1..self.workers.len()).contains(&w) {
            self.has_no_worker(w, open);
            self.pump();
        }
    }

    fn has_no_worker(&self, w: usize, open: &[u32]) {
        self.hands.ends(w);
        self.workers[w].borrow().set_onmessage(None);
        self.has_new_owner(w, open);
    }

    /// Worker `w` has all it needs now, and its kinds.
    fn takes_over(self: &Rc<Self>, w: usize, open: &[u32]) {
        if w >= self.workers.len() {
            return;
        }
        if self.hands.has_ended(w) {
            self.hands.is_there(w);
            // After all that was sent there about these kinds.
            let back = Array::of2(&tells::BACK.into(), &(w as u32).into());
            let _ = self.workers[0].borrow().post_message(&back);
        }
        self.has_new_owner(w, open);
        self.pump();
    }

    /// `port` leads to a worker that starts in place `w`.
    pub fn has_way(self: &Rc<Self>, w: usize, port: MessagePort) {
        let Some(place) = self.workers.get(w) else {
            return;
        };
        place.borrow().set_onmessage(None);
        self.listen(w, &port);
        let _ = port.post_message(&self.files);
        if self.is_stopped.get() {
            let _ = port.post_message(&Array::of2(&tells::STOPPED.into(), &1.into()));
        }
        if self.pause.borrow().is_on() {
            let _ = port.post_message(&Array::of2(&tells::PAUSED.into(), &1.into()));
        }
        place.replace(port);
        self.blind.borrow_mut()[w] = false;
    }

    /// Somebody else has the kinds of place `w` now, and knows nothing of them yet.
    fn has_new_owner(&self, w: usize, open: &[u32]) {
        self.rest(w, None);
        let kinds = || (w..self.places.len()).step_by(self.workers.len());
        {
            // What only the dead one had in memory is gone.
            let (mut line, keeper) = (self.line.borrow_mut(), self.keeper.borrow());
            for kind in kinds() {
                for i in 0..line.pieces(kind).len() {
                    let id = (kind as u32, i as u32);
                    if keeper.find(id).is_none() {
                        line.gone(kind, i);
                    }
                }
            }
        }
        // The others open when somebody asks about them.
        for kind in kinds().map(|k| k as u32) {
            let openings = self.openings.borrow();
            if openings.is_told(kind as usize) && !open.contains(&kind) {
                self.tell_open(kind, openings.opens_bare(kind as usize, self.eye.get().0));
            }
        }
    }

    /// Worker `w` doesn't read in a block any more, or in none of those that are to be empty.
    fn rest(&self, w: usize, block: Option<usize>) {
        let mut resting = self.resting.borrow_mut();
        let its = |r: &&mut (usize, u32)| block.is_none_or(|b| b == r.0);
        resting
            .iter_mut()
            .filter(its)
            .for_each(|r| r.1 &= !(1 << w));
        let mut keeper = self.keeper.borrow_mut();
        for (block, _) in resting.extract_if(.., |r| r.1 == 0) {
            keeper.rested(block);
        }
        let mut homeless = self.homeless.borrow_mut();
        homeless.retain(|(id, bytes)| keeper.find(*id).is_none() && keeper.put(*id, bytes).is_none());
        keeper.flush();
    }

    /// Also while so much comes that no timer has its turn.
    fn write_down(&self) {
        let now = now_ms();
        if now - self.saved.get() >= SAVE_MS as f64 {
            self.saved.set(now);
            self.keeper.borrow_mut().write_down();
        }
    }

    fn save(self: &Rc<Self>) {
        self.saves.set(self.saves.get() + 1);
        if !self.saves.get().is_multiple_of(FOR_GOOD) {
            return self.write_down();
        }
        self.keeper.borrow_mut().save();
        // What had to go or came damaged after it was loaded ahead, though nobody has moved.
        let lacks = self.line.borrow_mut().lacks();
        let due = {
            let line = self.line.borrow();
            line.holds_back() || line.may_try(now_ms() / 1000.0)
        };
        if lacks {
            self.aimed.set(None);
        }
        if lacks || due {
            self.pump();
        }
        // Nobody says where the camera is while the page is hidden, and the others can't wait for that.
        let long = |from| now_ms() / 1000.0 - from > ALONE;
        if self.openings.borrow().holds() && self.alone_from.get().is_some_and(long) {
            self.go_on(&mut self.openings.borrow_mut());
            self.open_ahead();
        }
        self.open_far();
        self.tell_late();
    }

    /// The browser has deleted the store while it is open here. What is in it goes into a new one, for the next visit. Tells
    /// the page how many blocks that were, how many seconds it took, and why it failed if it did.
    async fn keep_again(self: Rc<Self>) {
        if self.is_copying.replace(true) {
            return;
        }
        let from = now_ms();
        let twin = Keeper::twin().await;
        let taken = twin.and_then(|twin| self.keeper.borrow_mut().take_twin(twin));
        let mut blocks = 0;
        while taken.is_ok() && self.keeper.borrow_mut().copy_block() {
            blocks += 1;
            let _ = JsFuture::from(sleep(COPY_MS)).await;
        }
        let why = match taken {
            Err(why) => why,
            Ok(()) if !self.keeper.borrow().has_twin() => "it takes no more".into(),
            Ok(()) => String::new(),
        };
        let took = (now_ms() - from) / 1000.0;
        let said = Array::of3(&blocks.into(), &took.into(), &why.into());
        self.steps.tell("afresh", said.into());
        self.is_copying.set(false);
    }

    /// Tells the page which zones have waited for long to be open, and for what, for its report.
    fn tell_late(&self) {
        let late = self.openings.borrow_mut().late(now_ms() / 1000.0);
        if late.is_empty() && !self.is_late.get() {
            return;
        }
        self.is_late.set(!late.is_empty());
        let numbers = late.iter().flat_map(|&(kind, what, s)| [kind as f64, what as u8 as f64, s]);
        let numbers: Vec<f64> = numbers.collect();
        self.steps.tell("late", Float64Array::from(&numbers[..]).into());
    }

    fn hear(self: &Rc<Self>, w: usize, said: &Array) {
        let n = |i| said.get(i).as_f64().unwrap_or(0.0);
        let kind = n(1) as usize;
        let mut line = self.line.borrow_mut();
        match n(0) as u32 {
            says::ADD => {
                self.sources.borrow_mut()[kind] = Source {
                    url: said.get(2).as_string().unwrap_or_default(),
                };
                let pieces = pieces_in(&said.get(4).unchecked_into());
                if !pieces.is_empty() {
                    let here = said.get(5).unchecked_into::<Uint8Array>().to_vec();
                    let keeper = self.keeper.borrow();
                    let is_kept = |i| keeper.find((kind as u32, i)).is_some();
                    let here = (0..).zip(&here).map(|(i, &h)| h != 0 || is_kept(i));
                    let here: Vec<bool> = here.collect();
                    if line.pieces(kind).is_empty() {
                        line.add(kind, pieces, &here, self.places[kind].clone());
                        let words = said.get(3).dyn_into::<Uint32Array>().ok();
                        line.stands(kind, words.and_then(|w| Spots::from_words(&w.to_vec())));
                    } else {
                        line.found(kind, &here); // by a worker that took over
                    }
                }
                if let Ok(begun) = said.get(7).dyn_into::<Uint8Array>() {
                    let begun = (n(6) as u64, begun.to_vec());
                    self.ahead.borrow_mut().insert(kind, begun);
                }
                line.opens(kind, false);
                self.openings.borrow_mut().opened(kind);
            }
            says::FAILED => {
                line.opens(kind, false);
                let now = now_ms() / 1000.0;
                let mut openings = self.openings.borrow_mut();
                openings.failed(kind, now);
                self.go_on(&mut openings);
            }
            says::WANT => {
                let mut there = Vec::new();
                for i in 3..said.length() {
                    let piece = n(i) as usize;
                    if line.is_broken(kind, piece) {
                        self.tell_broken(kind, piece);
                    } else if line.is_here(kind, piece) {
                        there.push(piece as u32);
                    } else if !line.is_first(kind, piece) && !self.openings.borrow().is_near(kind) {
                        // Too far away for detail. The streamer asks again now and then.
                        self.tell_broken(kind, piece);
                    } else {
                        line.want(kind, piece, n(2) as f32);
                    }
                }
                self.tell_places(&mut line, kind, &there, n(2) as f32);
            }
            says::DAMAGED => {
                let piece = n(2) as usize;
                let id = (kind as u32, piece as u32);
                let mut keeper = self.keeper.borrow_mut();
                let place = keeper.find(id);
                // It may have moved while the worker was reading, or somebody has said so already.
                // The worker also says that it wants it, and that is answered.
                let blind = self.blind.borrow()[w];
                if place.map_or(n(3) < 0.0, |p| blind || p as f64 == n(3)) {
                    keeper.forget(id);
                    if line.damaged(kind, piece) {
                        self.give_up_one(kind, piece);
                    }
                }
            }
            says::GONE => {
                // Gone from the worker's memory. What is on disk is still here.
                let keeper = self.keeper.borrow();
                for piece in (2..said.length()).map(n) {
                    let id = (kind as u32, piece as u32);
                    if keeper.find(id).is_none() {
                        line.gone(kind, piece as usize);
                    }
                }
            }
            says::USED => {
                let now = now_ms() / 1000.0;
                (2..said.length()).for_each(|i| line.used(kind, n(i) as usize, now));
            }
            says::KEEP => {
                let (piece, bytes) = (n(2) as u32, said.get(3).unchecked_into::<Uint8Array>());
                let mut parcel = Parcel::default();
                self.keep(
                    &mut line,
                    kind,
                    vec![(piece, bytes.to_vec(), false)],
                    &mut parcel,
                );
                if piece < FRONT && parcel.places.first().is_some_and(|&p| p >= 0.0) {
                    parcel.send(&self.worker_of(kind), tells::CAME, kind);
                }
                self.make_room(&mut line);
            }
            says::WHERE => {
                let blind = said.get(2).is_truthy();
                self.blind.borrow_mut()[w] = blind;
                let mut all = Parcel::default();
                let keeper = self.keeper.borrow();
                for (i, at, len) in keeper.of(kind as u32) {
                    if !blind {
                        all.add(i, Some(at), len);
                    } else if i >= FRONT {
                        let mut bytes = vec![0; len as usize];
                        if keeper.read(at, &mut bytes) {
                            all.add(i, None, len);
                            all.bytes.extend(bytes);
                        }
                    }
                }
                // Whoever asked waits for it, even if the kind has another worker by now.
                all.send(&self.workers[w].borrow(), tells::PLACES, kind);
            }
            says::RESTED => self.rest(w, Some(kind)),
            says::REFUSED => {
                drop(line);
                let url = said.get(3).as_string().unwrap_or_default();
                return self.refused(url, n(2));
            }
            says::HERE => {
                drop(line);
                let open = said.get(2).unchecked_into::<Uint32Array>().to_vec();
                return self.takes_over(w, &open);
            }
            says::LOADED => {
                let why = if n(2) == 1.0 {
                    Why::Tables
                } else {
                    Why::Opening
                };
                self.count(&mut line, kind, why, n(3) as u64, n(4) as u64);
            }
            _ => {}
        }
        drop(line);
        let is_over = [says::ADD, says::FAILED].contains(&(n(0) as u32));
        if is_over {
            self.has_opened();
        }
        self.pump();
        if is_over {
            self.tell_rest(0.0);
        }
    }

    /// The server has asked for a pause of so many seconds, or 0 if it doesn't say. Everybody waits.
    fn refused(self: &Rc<Self>, url: String, asked: f64) {
        let (now, chance) = (now_ms() / 1000.0, js_sys::Math::random());
        let wait = self.pause.borrow_mut().begin(now, asked, chance);
        if let Some(wait) = wait {
            self.tell_paused(true);
            self.tell_slower(wait);
            spawn_local(self.clone().wait_out(url, wait));
        }
    }

    async fn wait_out(self: Rc<Self>, url: String, mut wait: f64) {
        loop {
            let until = now_ms() / 1000.0 + wait;
            loop {
                // Otherwise a wait like this looks as if a worker had died over its questions.
                self.tell_rest(0.0);
                let left = until - now_ms() / 1000.0;
                if left <= 0.0 {
                    break;
                }
                let _ = JsFuture::from(sleep((left.min(AWAKE) * 1000.0) as i32 + 1)).await;
            }
            let Err(asked) = self.ask_one_byte(&url).await else {
                break;
            };
            let chance = js_sys::Math::random();
            wait = self.pause.borrow_mut().again(asked, chance);
            self.tell_slower(wait);
        }
        self.pause.borrow_mut().end(now_ms() / 1000.0);
        self.tell_paused(false);
        self.steps.tell("faster", JsValue::NULL);
        self.tell_rest(0.0);
        self.pump();
    }

    /// Whether the server answers again. If not, how many seconds it asks for, or 0. An answer that says something else
    /// is one too: whoever gets it next knows what to do. No answer is none.
    async fn ask_one_byte(&self, url: &str) -> Result<(), f64> {
        let watch = Watch::new(None, SILENT_MS).map_err(|_| 0.0)?;
        let headers = obj(&[("Range", "bytes=0-0".into())]);
        let ask = obj(&[("headers", headers.into()), ("cache", "no-store".into())]);
        set(&ask, "signal", &watch.signal());
        let answer = self.scope.fetch_with_str_and_init(url, ask.unchecked_ref());
        let answer = JsFuture::from(answer).await.map_err(|_| 0.0)?;
        refusal(&answer.unchecked_into()).map_or(Ok(()), Err)
    }

    fn tell_paused(&self, paused: bool) {
        self.line.borrow_mut().pause(paused);
        let say = Array::of2(&tells::PAUSED.into(), &(paused as u32).into());
        for port in &self.workers {
            let _ = port.borrow().post_message(&say);
        }
    }

    fn tell_slower(&self, wait: f64) {
        let requests = self.tally.borrow().requests() as f64;
        let say = obj(&[("wait", wait.into()), ("requests", requests.into())]);
        self.steps.tell("slower", say.into());
    }

    /// One zone less is being opened.
    fn has_opened(&self) {
        let from = self.alone_from.get().unwrap_or(now_ms() / 1000.0);
        self.alone_from.set(Some(from));
        self.aimed.set(None);
        // Its loader is free for the next one.
        self.open_ahead();
        let busy = match self.begun.get() {
            true => self.openings.borrow().is_busy(),
            // Whoever flies off at once always has something ahead that is being opened.
            false => self.openings.borrow().coming() > 0,
        };
        if busy {
            return;
        }
        let mut line = self.line.borrow_mut();
        line.open_first(0.0);
        self.begun.set(true);
        // By now their fronts and tables are there.
        line.set_room(self.keeper.borrow().room());
    }

    /// Has the zones opened that come near: whenever the camera has moved, and when a loader is free again.
    fn open_ahead(&self) {
        let now = now_ms() / 1000.0;
        let ((eye, _), way) = (self.eye.get(), self.way.get());
        let rate = self.line.borrow().rate();
        let kinds = self.openings.borrow_mut().look(eye, way, now, rate);
        if kinds.is_empty() {
            return;
        }
        let mut line = self.line.borrow_mut();
        let until = match self.begun.get() {
            true => now + OPENING,
            false => f64::INFINITY,
        };
        line.open_first(until);
        for kind in kinds {
            line.opens(kind as usize, true);
            let bare = self.openings.borrow().opens_bare(kind as usize, eye);
            self.tell_open(kind, bare);
        }
    }

    /// Has zones further out opened while the line has nothing else to do. At the start as soon as all near ones
    /// are open: PLAY waits for those zones too. A city that lay two cells too far off was asked for last, 28 s after the
    /// start, when all else was there, and then the line stood half empty for 3.4 s behind its many small pieces.
    fn open_far(&self) {
        let near = self.begun.get() && self.heard.get() && !self.openings.borrow().is_busy();
        let starts = !self.all_came.get() && !self.openings.borrow().holds();
        if !near || !starts && !self.line.borrow().is_idle() {
            return;
        }
        let mut line = self.line.borrow_mut();
        let most = FAR_MOST[!self.keeper.borrow().is_on_disk() as usize];
        let now = now_ms() / 1000.0;
        let (eye, _) = self.eye.get();
        let far = &mut *self.openings.borrow_mut();
        for kind in far.far(eye, now, most, |k| line.opening(k)) {
            line.opens(kind as usize, true);
            self.tell_open(kind, far.opens_bare(kind as usize, eye));
        }
    }

    /// The first picture is here, or nobody waits for it any longer: all else may come.
    fn go_on(&self, openings: &mut Openings) {
        if !openings.holds() {
            return;
        }
        openings.go_on();
        for w in &self.workers {
            let plants = Array::of1(&tells::PLANTS.into());
            let _ = w.borrow().post_message(&plants);
        }
    }

    /// `bare`: without its fields of plants, which then come after `go_on`.
    fn tell_open(&self, kind: u32, bare: bool) {
        let open = Array::of3(&tells::OPEN.into(), &kind.into(), &(bare as u32).into());
        let _ = self.worker_of(kind as usize).post_message(&open);
    }

    /// Tells a worker where pieces lie that are on disk. One that isn't any more is fetched.
    fn tell_places(&self, line: &mut Line, kind: usize, pieces: &[u32], rank: f32) {
        let mut parcel = Parcel::default();
        let blind = self.blind.borrow()[self.hands.of(kind)];
        let keeper = self.keeper.borrow();
        for &piece in pieces {
            let place = keeper.find((kind as u32, piece));
            let len = line.pieces(kind)[piece as usize].len;
            let read = |at| {
                let mut bytes = vec![0; len as usize];
                let read = keeper.read(at, &mut bytes);
                read.then_some(bytes)
            };
            match (place, blind) {
                (Some(at), false) => parcel.add(piece, Some(at), len),
                (Some(at), true) if let Some(bytes) = read(at) => {
                    parcel.add(piece, None, len);
                    parcel.bytes.extend(bytes);
                }
                _ => {
                    line.gone(kind, piece as usize);
                    line.want(kind, piece as usize, rank);
                    if line.is_broken(kind, piece as usize) {
                        self.tell_broken(kind, piece as usize);
                    }
                }
            }
        }
        if !parcel.pieces.is_empty() {
            parcel.send(&self.worker_of(kind), tells::CAME, kind);
        }
    }

    /// Writes pieces to disk, each with whether somebody waits for it. What can't be written goes
    /// into the parcel as it is. A worker that can't read the disk gets only what it waits for:
    /// the rest it asks for when it needs it.
    fn keep(&self, line: &mut Line, kind: usize, came: Vec<Came>, to: &mut Parcel) {
        let blind = self.blind.borrow()[self.hands.of(kind)];
        let mut keeper = self.keeper.borrow_mut();
        let mut places = vec![None; came.len()];
        for ((piece, bytes, _), place) in came.iter().zip(&mut places) {
            let id = (kind as u32, *piece);
            *place = keeper.put(id, bytes);
            if place.is_none() && keeper.takes_more() {
                let mut homeless = self.homeless.borrow_mut();
                let waiting: usize = homeless.iter().map(|h| h.1.len()).sum();
                if waiting + bytes.len() <= HOMELESS {
                    homeless.push((id, bytes.clone()));
                }
            }
        }
        if !keeper.flush() {
            places.fill(None);
            let ids = came.iter().map(|c| (kind as u32, c.0));
            ids.for_each(|id| keeper.forget(id));
            line.set_room(0);
        }
        for ((piece, bytes, awaited), place) in came.into_iter().zip(places) {
            if blind && place.is_some() && !awaited {
                continue;
            }
            let place = place.filter(|_| !blind);
            to.add(piece, place, bytes.len() as u32);
            if place.is_none() {
                to.bytes.extend(bytes);
            }
        }
    }

    /// Empties blocks for the next pieces. Whoever was sent places has to have them before this.
    fn make_room(&self, line: &mut Line) {
        let now = now_ms() / 1000.0;
        let mut keeper = self.keeper.borrow_mut();
        loop {
            // A front has many parts, and what it is worth goes by all pieces of its zone.
            let fronts: Vec<OnceCell<f32>> = vec![OnceCell::new(); self.places.len()];
            let worth = |id: (u32, u32)| match id.1 < FRONT {
                true => line.worth(id.0 as usize, id.1 as usize, now),
                false => *fronts[id.0 as usize].get_or_init(|| line.worth_open(id.0 as usize, now)),
            };
            // Before the first zones are known, nobody can say what is worth keeping.
            let Some(leaving) = keeper.make_room(self.begun.get().then_some(worth)) else {
                break;
            };
            for &(z, i) in leaving.gone.iter().filter(|id| id.1 < FRONT) {
                line.gone(z as usize, i as usize);
            }
            let moved = leaving.moves.iter().map(|m| (m.id, m.to as f64));
            let all = moved.chain(leaving.gone.iter().map(|&id| (id, -1.0)));
            let all: Vec<_> = all.filter(|(id, _)| id.1 < FRONT).collect();
            for (w, port) in self.workers.iter().enumerate() {
                let mine = || {
                    let mine = |id: &(u32, u32)| self.hands.of(id.0 as usize) == w;
                    all.iter().filter(move |(id, _)| mine(id))
                };
                let kinds: Vec<u32> = mine().map(|(id, _)| id.0).collect();
                let pieces: Vec<u32> = mine().map(|(id, _)| id.1).collect();
                let places: Vec<f64> = mine().map(|&(_, at)| at).collect();
                let _ = port.borrow().post_message(&Array::of5(
                    &tells::LEFT.into(),
                    &(leaving.block as u32).into(),
                    &Uint32Array::from(&kinds[..]),
                    &Uint32Array::from(&pieces[..]),
                    &Float64Array::from(&places[..]),
                ));
            }
            let mut resting = self.resting.borrow_mut();
            resting.push((leaving.block, self.hands.all()));
        }
    }

    fn worker_of(&self, kind: usize) -> Ref<'_, MessagePort> {
        self.workers[self.hands.of(kind)].borrow()
    }

    fn tell_broken(&self, kind: usize, piece: usize) {
        let lost = Array::of3(
            &tells::BROKEN.into(),
            &(kind as u32).into(),
            &(piece as u32).into(),
        );
        let _ = self.worker_of(kind).post_message(&lost);
    }

    /// The camera: metres from the middle of the world, and metres a second. `stage`: what has been reached there.
    /// `still`: with so many zones open nothing is on its way to the picture any more, or 0. `shown`: see `Openings::begins`.
    pub fn look_from(self: &Rc<Self>, eye: [f32; 3], speed: f32, stage: Stage, still: u32, shown: &[u32]) {
        let is_news = self.still.replace(still) != still;
        let flies = stage >= Stage::Flies;
        let (old, _) = self.eye.replace((eye, speed));
        let now = now_ms() / 1000.0;
        let since = self.looked.replace(Some(now)).map_or(0.0, |at| now - at);
        let way = [0, 2].map(|k| eye[k] - old[k]);
        let jumped = way[0].hypot(way[1]) > JUMP || since <= 0.0;
        let way = way.map(|m| if jumped { 0.0 } else { m / since as f32 });
        self.way.set(way);
        {
            let mut openings = self.openings.borrow_mut();
            if openings.holds() {
                openings.begins(shown);
                let from = self.alone_from.get().unwrap_or(now);
                self.alone_from.set(Some(from));
                if flies || now - from > ALONE {
                    self.go_on(&mut openings);
                }
            }
        }
        let fronts = self.openings.borrow().holds() && !shown.is_empty();
        self.line.borrow_mut().fronts_first(fronts);
        self.line.borrow_mut().flies(flies && !jumped);
        self.open_ahead();
        // Only the first time: later nobody waits for a whole view.
        let until = match self.view_until.get() {
            _ if flies => 0.0,
            None => now + FIRST_VIEW,
            Some(until) => until,
        };
        self.view_until.set(Some(until));
        self.line.borrow_mut().view_first(until);
        // Also only the first time.
        let until = match self.sharp_until.get() {
            _ if stage == Stage::Sharp => 0.0,
            None => now + SHARPENS,
            Some(until) => until,
        };
        self.sharp_until.set(Some(until));
        self.line.borrow_mut().sharpens(now < until);
        self.pump();
        let beside = self.openings.borrow().coming_beside(eye);
        if !self.heard.replace(true) || self.beside.get() != beside || is_news {
            self.tell_rest(0.0);
        }
    }

    /// Asks for as much as may be asked for now.
    fn pump(self: &Rc<Self>) {
        let now = now_ms() / 1000.0;
        let mut line = self.line.borrow_mut();
        let (eye, speed) = self.eye.get();
        let anew = |old: [f32; 3]| {
            let moved = (0..3).map(|k| (old[k] - eye[k]).powi(2)).sum::<f32>();
            moved > MOVED * MOVED || cell_of(&old) != cell_of(&eye)
        };
        if self.aimed.get().is_none_or(anew) {
            self.aimed.set(Some(eye));
            line.aim(eye, speed);
        }
        while let Some(fetch) = line.next(now) {
            if self.running.replace(self.running.get() + 1) == 0 {
                self.since.set(now);
                self.came.set(0.0);
            }
            let cutter = Cutter::new(&fetch, line.pieces(fetch.zone));
            spawn_local(self.clone().run(fetch, cutter));
        }
        if line.is_full() && self.tally.borrow_mut().stop() {
            self.tell_limit(&mut line, Limit::Careful);
        }
        drop(line);
        self.open_far();
        if !self.all_came.get() && self.running.get() == 0 && self.begun.get() && self.heard.get() && self.missing() == 0 && self.stands() {
            self.all_came.set(true);
        }
        // Something was given up, or doesn't come twice any more, and no request will say so.
        if self.running.get() == 0 && self.missing() != self.told.get() {
            self.tell_rest(0.0);
        }
    }

    async fn run(self: Rc<Self>, fetch: Fetch, cutter: Cutter) {
        let trial = self.line.borrow().is_trial(&fetch);
        let result = match fetch.stashed {
            true => {
                self.unstash(&fetch).await;
                Ok(())
            }
            false => self.fetch(&fetch, cutter).await,
        };
        let now = now_ms() / 1000.0;
        if trial && !self.line.borrow().is_trial(&fetch) {
            let url = self.sources.borrow()[fetch.zone].url.clone();
            web_sys::console::info_1(&format!("{url} can be had again").into());
            self.steps.about(fetch.zone);
            self.steps.tell("back", url.into());
        }
        self.running.set(self.running.get() - 1);
        // A request that was lost without a word is made again at once, and nobody is told.
        // So is one that the server refused, once the pause for everybody is over.
        let lost = matches!(result, Err(Ended::Lost | Ended::Refused(_)));
        if let Err(Ended::Refused(asked)) = result {
            let url = self.sources.borrow()[fetch.zone].url.clone();
            self.refused(url, asked);
        }
        let failed = result.is_err() && !lost;
        let mut broken = Vec::new();
        let pause = {
            let mut line = self.line.borrow_mut();
            if let Err(Ended::Refused(_)) = &result {
                self.count(&mut line, fetch.zone, fetch.why, 1, 0);
            }
            if let Err(Ended::Other(why, bytes)) = &result {
                self.count(&mut line, fetch.zone, fetch.why, 1, *bytes);
                if let Some(awaited) = line.is_another(fetch.zone, now) {
                    self.give_up(fetch.zone, &awaited, why);
                }
            }
            if matches!(result, Err(Ended::Short)) {
                match line.is_short(&fetch, now) {
                    (awaited, true) => self.give_up(fetch.zone, &awaited, SHORT),
                    (awaited, false) => broken = awaited,
                }
            }
            line.over(&fetch, failed, now)
        };
        broken.iter().for_each(|&p| self.give_up_one(fetch.zone, p));
        let tried = fetch.pieces.start;
        if trial && self.line.borrow().is_broken(fetch.zone, tried) {
            // Somebody may have asked for just this piece meanwhile.
            self.tell_broken(fetch.zone, tried);
        }
        // The others go on while this one waits.
        self.pump();
        if self.running.get() == 0 {
            self.tell_rest(0.0);
        }
        let why = match result {
            Err(Ended::Broke(why) | Ended::Other(why, _)) => Some(why),
            Err(Ended::Short) => Some(SHORT.into()),
            _ => None,
        };
        // That a trial fails is no news.
        if let Some(why) = why.filter(|_| !trial) {
            let url = self.sources.borrow()[fetch.zone].url.clone();
            let why = format!("{url}: {why}");
            web_sys::console::warn_1(&why.as_str().into());
            let wait = (pause * 1000.0) as i32;
            let broken = obj(&[("why", why.into()), ("wait", wait.into())]);
            self.steps.about(fetch.zone);
            self.steps.tell("broken", broken.into());
            self.broke.set(true);
            // A little more, or the clock may not have got there yet.
            if self.steps.pause(wait + 20).await {
                self.line.borrow_mut().hurry(fetch.zone);
            }
            self.pump();
        }
    }

    /// One piece can't be had, and the rest of its file can.
    fn give_up_one(&self, kind: usize, piece: usize) {
        let url = self.sources.borrow()[kind].url.clone();
        web_sys::console::error_1(&format!("{url}: piece {piece} stays broken").into());
        if self.unread.borrow_mut().insert(kind) {
            self.steps.about(kind);
            self.steps.tell("unread", url.into());
        }
        self.tell_broken(kind, piece);
    }

    /// Nothing more comes of this file: the server has another one now, or can't send this one. `why`: what it said.
    fn give_up(&self, kind: usize, awaited: &[usize], why: &str) {
        let url = self.sources.borrow()[kind].url.clone();
        web_sys::console::error_1(
            &format!("{url} can't be had, or is another file on the server now: {why}").into(),
        );
        awaited.iter().for_each(|&p| self.tell_broken(kind, p));
        self.steps.about(kind);
        let changed = obj(&[("url", url.into()), ("why", why.into())]);
        self.steps.tell("changed", changed.into());
    }

    async fn fetch(self: &Rc<Self>, fetch: &Fetch, cutter: Cutter) -> Result<(), Ended> {
        let (times, _) = self.lost.get();
        let short = ALL_SILENT_MS.get(times).copied();
        let others = short.map(|ms| (self.beats.clone(), ms));
        let watch = Watch::among(None, SILENT_MS, others).map_err(|e| message(&e))?;
        let done = self.fetch_with(&watch, fetch, cutter).await;
        if done.is_ok() || !watch.is_quiet() || short.is_none() {
            return done;
        }
        // They all end together, and that counts once.
        let now = now_ms();
        if now - self.lost.get().1 > 2_000.0 {
            self.lost.set((times + 1, now));
            self.steps.at(&format!(
                "asking again for everything: {}",
                watch.why().unwrap_or_default()
            ));
        }
        Err(Ended::Lost)
    }

    async fn fetch_with(
        self: &Rc<Self>,
        watch: &Watch,
        fetch: &Fetch,
        mut cutter: Cutter,
    ) -> Result<(), Ended> {
        let failed = |e: JsValue| watch.why().unwrap_or_else(|| message(&e));
        let Source { url } = self.sources.borrow()[fetch.zone].clone();
        let to = fetch.bytes.end - 1;
        // What the front brought along of it isn't asked for again.
        if let Entry::Occupied(e) = self.ahead.borrow_mut().entry(fetch.zone)
            && e.get().0 == fetch.bytes.start
        {
            cutter.add(&e.remove().1, |_, _| {});
        }
        let from = cutter.at();
        // Not "only if the file is still the same one" (If-Range): GitHub Pages keeps each file on several servers, each
        // with a time and a mark (ETag) of its own, and which one answers changes every few minutes. Then it would send
        // the whole file. That it is the same one, its size below and the checksum of each piece tell.
        let headers = obj(&[("Range", format!("bytes={from}-{to}").into())]);
        // The browser's cache would keep it a second time.
        let ask = obj(&[("headers", headers.into()), ("cache", "no-store".into())]);
        set(&ask, "signal", &watch.signal());
        let began = now_ms();
        let answer = self
            .scope
            .fetch_with_str_and_init(&url, ask.unchecked_ref());
        let answer = JsFuture::from(answer).await.map_err(failed)?;
        let answer: Response = answer.unchecked_into();
        if let Some(asked) = refusal(&answer) {
            return Err(Ended::Refused(asked));
        }
        let status = answer.status();
        match status {
            206 => {}
            408 | 500.. => return Err(format!("status {status}").into()),
            // The file is another one now, or shorter, or gone, or the server can't send parts.
            // Nobody can see how much of a whole one was on its way.
            _ => {
                let came = if status == 200 { to + 1 - from } else { 0 };
                return Err(Ended::Other(
                    format!("status {status} and not a part"),
                    came,
                ));
            }
        }
        let part = answer.headers().get("content-range").ok().flatten();
        let size = self.tally.borrow().size(fetch.zone);
        let fits = |(at, all): (u64, Option<u64>)| at == from && all.is_none_or(|all| all == size);
        if part.is_some_and(|p| !part_in(&p).is_some_and(fits)) {
            return Err(Ended::Other(
                "another part than was asked for".into(),
                to + 1 - from,
            ));
        }
        let first_byte = (now_ms() - began) / 1000.0;
        {
            let (now, mut answers) = (now_ms() / 1000.0, self.answers.borrow_mut());
            answers.retain(|a| now - a[0] < LATELY);
            answers.push([now, first_byte]);
            self.line.borrow_mut().answered(first_byte, now);
        }
        let body = answer.body().ok_or("an empty answer")?;
        let reader: ReadableStreamDefaultReader = body.get_reader().unchecked_into();
        watch.reads(&reader, SILENT_MS);
        let kind = fetch.zone;
        let mut first = true;
        while !cutter.is_done() {
            let part = JsFuture::from(reader.read()).await.map_err(failed)?;
            if let Some(why) = watch.why() {
                return Err(why.into());
            }
            watch.heard();
            self.beats.set(self.beats.get().wrapping_add(1));
            self.lost.set((0, self.lost.get().1));
            let Ok(bytes) = get(&part, "value").dyn_into::<Uint8Array>() else {
                if first {
                    self.count(&mut self.line.borrow_mut(), kind, fetch.why, 1, 0);
                }
                return Err(Ended::Short);
            };
            if self.broke.take() {
                self.steps.tell("flows", JsValue::NULL);
            }
            let held = bytes.to_vec();
            let_go(&bytes);
            let first = std::mem::take(&mut first) as u64;
            let mut line = self.line.borrow_mut();
            self.count(&mut line, kind, fetch.why, first, held.len() as u64);
            drop(line);
            let mut came = Vec::new();
            cutter.add(&held, |piece, bytes| {
                came.push((piece as u32, bytes.to_vec(), false))
            });
            // Of a file that was given up meanwhile nobody waits for anything. And between two pieces that were missing
            // there may be some that are here.
            came.retain(|c| self.line.borrow().is_asked(kind, c.0 as usize));
            if !came.is_empty() {
                if self.stash.is_some() {
                    spawn_local(self.clone().stash_away(kind, came.clone()));
                }
                self.arrived(kind, came);
                // So much less is under way, so what waited for that may go.
                self.pump();
            }
            self.measure(held.len());
        }
        // All of it is here. Its end comes with the last bytes or right behind them, and a request that isn't read to
        // its end is one that the browser breaks off.
        let _ = JsFuture::from(reader.read()).await;
        Ok(())
    }

    /// Pieces are here, from the line or from the second store.
    fn arrived(&self, kind: usize, mut came: Vec<Came>) {
        let mut line = self.line.borrow_mut();
        let now = now_ms() / 1000.0;
        for (piece, _, awaited) in &mut came {
            *awaited = line.came(kind, *piece as usize);
            line.used(kind, *piece as usize, now);
        }
        let mut parcel = Parcel::default();
        self.keep(&mut line, kind, came, &mut parcel);
        if !parcel.pieces.is_empty() {
            parcel.send(&self.worker_of(kind), tells::CAME, kind);
        }
        self.make_room(&mut line);
        self.write_down();
    }

    /// What came over the line goes into the second store too.
    async fn stash_away(self: Rc<Self>, kind: usize, came: Vec<Came>) {
        let Some(stash) = &self.stash else { return };
        for (piece, bytes, _) in came {
            if stash.put(kind, piece, &bytes).await {
                self.line.borrow_mut().stashed(kind, piece as usize, true);
            }
        }
    }

    /// Reads pieces from the second store. What isn't there any more comes over the line next.
    async fn unstash(&self, fetch: &Fetch) {
        let Some(stash) = &self.stash else { return };
        let kind = fetch.zone;
        let pieces: Vec<u32> = fetch.pieces.clone().map(|p| p as u32).collect();
        let read = stash.read(kind, &pieces).await;
        let mut came = Vec::new();
        for (piece, bytes) in pieces.into_iter().zip(read) {
            let mut line = self.line.borrow_mut();
            let len = line.pieces(kind)[piece as usize].len as usize;
            match bytes.filter(|b| b.len() == len) {
                Some(bytes) if !line.is_broken(kind, piece as usize) => {
                    came.push((piece, bytes, false));
                }
                Some(_) => {}
                None => line.stashed(kind, piece as usize, false),
            }
        }
        if !came.is_empty() {
            self.arrived(kind, came);
        }
    }

    fn tell_stopped(&self, stopped: bool) {
        self.is_stopped.set(stopped);
        let say = Array::of2(&tells::STOPPED.into(), &(stopped as u32).into());
        for port in &self.workers {
            let _ = port.borrow().post_message(&say);
        }
    }

    /// So much came. If that is too much for one visit, whatever the fault, it ends here.
    fn count(&self, line: &mut Line, kind: usize, why: Why, requests: u64, bytes: u64) {
        let mut tally = self.tally.borrow_mut();
        let before = tally.limit();
        let further = tally.add(kind, why, requests, bytes);
        line.set_left(tally.left());
        drop(tally);
        if further {
            self.tell_limit(line, before);
        }
    }

    /// The visit has gone past a limit.
    fn tell_limit(&self, line: &mut Line, before: Limit) {
        let tally = self.tally.borrow();
        line.set_limit(tally.limit());
        if tally.limit() == Limit::Stop {
            self.tell_stopped(true);
        }
        let text = tally.report();
        if before == Limit::None {
            web_sys::console::error_1(&format!("Too much downloaded: {text}").into());
        }
        let say = [
            ("stopped", (tally.limit() == Limit::Stop).into()),
            ("came", (tally.came() as f64).into()),
            ("needed", (tally.needed() as f64).into()),
            ("text", text.into()),
        ];
        self.steps.tell("too_much", obj(&say).into());
    }

    fn measure(&self, bytes: usize) {
        let now = now_ms() / 1000.0;
        self.came.set(self.came.get() + bytes as f64);
        let time = now - self.since.get();
        if time >= 0.5 {
            let rate = self.came.replace(0.0) / time;
            self.since.set(now);
            self.line.borrow_mut().measured(rate);
            // Whoever waits for a page can see that the line isn't dead.
            self.tell_rest(rate);
        }
    }

    /// Bytes that are still to come by themselves.
    fn missing(&self) -> u64 {
        self.line.borrow().rest().map(|z| z[1]).sum()
    }

    /// Zones further out open once nothing is missing around, and only then the picture can ask for more of them. So whoever
    /// lets somebody in when all around is here, lets them in before the first view is finished: 11 MB of a city came after that.
    /// Whether no such zone is still to open, the picture knows all that are, and it stands still.
    fn stands(&self) -> bool {
        let most = FAR_MOST[!self.keeper.borrow().is_on_disk() as usize];
        let (line, openings) = (self.line.borrow(), self.openings.borrow());
        let far = openings.coming_far(self.eye.get().0, now_ms() / 1000.0, most, |k| line.opening(k));
        far == 0 && self.still.get() as usize == openings.open()
    }

    /// Tells the loading screen and `World` how much is still to come, and that the line lives.
    fn tell_rest(&self, rate: f64) {
        self.told.set(self.missing());
        let mut zones = Vec::new();
        let mut coarse = 0.0;
        for [first, missing, total] in self.line.borrow().rest().map(|z| z.map(|b| b as f64)) {
            coarse += first;
            zones.extend([missing, total]);
        }
        // Five numbers for each zone, and the last one is what came of it over the line, its front and its tables too.
        let tally = self.tally.borrow();
        let of = |(k, z): (usize, [u64; 4])| [z[0], z[1], z[2], z[3], tally.came_of(k)].map(|b| b as f64);
        let visit: Vec<f64> = self.line.borrow().visit().enumerate().flat_map(of).collect();
        drop(tally);
        let sum = |k: usize| zones.iter().skip(k).step_by(2).sum::<f64>();
        let (missing, total) = (sum(0), sum(1));
        let all = [
            ("missing", missing.into()),
            ("total", total.into()),
            ("rate", rate.into()),
            ("zones", Float64Array::from(&zones[..]).into()),
            ("further", (self.line.borrow().wanted_far() as f64).into()),
            ("stands", self.stands().into()),
            ("visit", Float64Array::from(&visit[..]).into()),
        ];
        // Before all of the 5 x 5 are open nobody knows how much it is.
        if self.begun.get() {
            self.steps.tell("rest", obj(&all).into());
        }
        if self.heard.get() {
            let answers = self.answers.borrow();
            let quickest = answers.iter().map(|a| a[1]).fold(1.0, f64::min);
            let openings = self.openings.borrow();
            let whole = openings.is_all() && self.line.borrow().is_whole();
            // Of one that is just being opened nobody knows yet how much it is. PLAY waits for these only. One can fly
            // before that if its far shape is good enough.
            let opens = openings.coming() as f64;
            let beside = openings.coming_beside(self.eye.get().0);
            self.beside.set(beside);
            let news = [
                rate,
                coarse,
                whole as u8 as f64,
                quickest,
                missing + opens,
                beside as f64,
                self.pause.borrow().is_on() as u8 as f64,
            ];
            let _ = self.scope.post_message(&Float64Array::from(&news[..]));
        }
    }
}

/// If the server asks for a pause: for how many seconds, or 0 if it doesn't say.
pub fn refusal(answer: &Response) -> Option<f64> {
    let says = answer.headers().get("retry-after").ok().flatten();
    pause::is_refusal(answer.status()).then(|| pause::asked_for(says.as_deref()))
}

/// How far the picture has come where the camera is.
#[derive(Clone, Copy, Debug, PartialEq, PartialOrd)]
pub enum Stage {
    Opens,
    /// One can fly.
    Flies,
    /// And for a while nothing was missing in view.
    Sharp,
}

/// The message that tells the first loading worker where the camera is, how far the picture has come there, and which
/// kinds the first picture needs.
pub fn eye_out(eye: [f32; 3], speed: f32, stage: Stage, still: u32, shown: &[u32]) -> JsValue {
    let mut numbers = vec![eye[0], eye[1], eye[2], speed, stage as u8 as f32, still as f32];
    numbers.extend(shown.iter().map(|&k| k as f32));
    Float32Array::from(&numbers[..]).into()
}

/// None if the message is something else.
#[allow(clippy::type_complexity)]
pub fn eye_in(data: &JsValue) -> Option<([f32; 3], f32, Stage, u32, Vec<u32>)> {
    let numbers = data.dyn_ref::<Float32Array>()?.to_vec();
    let &[x, y, z, speed, stage, still, ref shown @ ..] = &numbers[..] else {
        return None;
    };
    let shown = shown.iter().map(|&k| k as u32).collect();
    let stage = match stage as u8 {
        0 => Stage::Opens,
        1 => Stage::Flies,
        _ => Stage::Sharp,
    };
    Some(([x, y, z], speed, stage, still as u32, shown))
}
