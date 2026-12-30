//! What to download next, and in how large pieces.
//!
//! A zone's file comes in **pieces**, each a segment of pages or tiles, in any order. What the
//! streamer asks for is *wanted*; the rest of all zones in the 5 x 5 cells around the player is loaded
//! *ahead* of the flight, onto the disk, at once and as fast as the line can. What is seen there decides
//! only the order, never whether something comes: whoever waited until it is needed would meet it
//! unloaded on a slow line. Zones further out aren't loaded ahead, or a world of 100 kinds would come
//! whole.
//!
//! First comes what one has to see to fly, then the coarse look of every zone, then what else is wanted, then the
//! rest of the zones around. That one waits until one can fly.
//! Wanted pieces and the others have requests of their own, so none waits behind a long line of
//! others, and nothing new is loaded ahead while something wanted has no request yet.
//!
//! No browser code here: `loader` fetches what [`Line::next`] says, and tells what came of it.

use std::cell::Cell;
use std::ops::Range;

use gpu::rows::CELL_METRES;

use crate::openings::FAR_MOST;
use crate::spots::{Near, Spots};
use crate::tally::{Limit, Why};

/// Requests at once: for what is wanted, and for what is loaded ahead. Wanted pieces are small and
/// lie scattered, so many have to be on their way at once to fill the line. One connection takes
/// them all with HTTP/2; without it the browser sends six and keeps the rest waiting.
pub const REQUESTS: [usize; 2] = [32, 4];
/// What is loaded ahead often lies in short runs between pieces that are here already. Then four requests are less than
/// the line brings while the next ones wait for their answer, so up to so many go, until this many seconds are under way.
/// While anything is wanted, see `FILLS`.
const MORE_AHEAD: usize = 16;
const AHEAD: [f64; 2] = [0.5, 4.0];
/// How long an answer takes when it waits behind no other is known for so many seconds, see `Line::looks`. An answer that
/// took at most so many times as long says that it's still true.
const KNOWN: f64 = 10.0;
const AS_LONG: f64 = 1.25;
/// Where somebody has to go gently, see `Line::gently`: requests at once for what nobody sees missing, bytes of a request that
/// goes ahead at most, and seconds that it lasts.
const GENTLY: (usize, u64, f64) = (8, 4 << 20, 1.0);
/// So many for what is wanted while zones open that the first picture shows. All requests share the line alike, and a
/// zone's front is only two or three of them.
const BESIDE_FRONTS: usize = 6;
/// Bytes of a request while there are neighbours to fill it with: at least, and at most for what is wanted and for what
/// is loaded ahead. A server counts requests, and GitHub Pages refuses them all after some thousands in a few minutes.
const LEAST: u64 = 256 << 10;
const MOST: [u64; 2] = [1 << 20, 16 << 20];
/// A request is as large as what the line brings in so many seconds.
const LASTS: [f64; 2] = [0.25, 2.5];
/// While so many seconds of wanted bytes are under way, the next ones wait: another request would only share the line
/// with them, and what is wanted meanwhile goes into fewer and larger ones.
const ENOUGH: f64 = 0.4;
/// But so many bytes at least, also before anybody knows the line.
const ENOUGH_LEAST: u64 = 1 << 20;
/// While somebody waits for the first view, and then as long as anything is wanted, so many times what comes until an
/// answer begins is under way: see `Line::fill`. That is just enough for a full line. More would hold up the small pieces,
/// and each of them leads to the next ones: with twice as much their first byte took 0.15 s instead of 0.06.
const FILLS: f64 = 1.0;
/// Until the first picture is sharp, so many times as much. The speed of the line is only known by what came, so a line that is once
/// half empty is taken for a slower one and stays so: at 200 Mbit/s and 0.1 s it brought 15 of 25 MB a second from second 2 to 18. Small
/// pieces may take a little longer meanwhile: PLAY waits for the whole world, not for them.
const FILLS_AT_FIRST: f64 = 2.0;
/// Nothing has been wanted for so many seconds: then nobody waits any more. Between two lots of small pieces the streamer
/// wants nothing for a moment, and large requests that went in it held up the next lot by half a second at 200 Mbit/s.
const QUIET: f64 = 0.5;
/// Bytes between two pieces of a request that nobody asked for, and that come along rather than asking twice. They would
/// come by themselves too, or are here already, and hold up what somebody waits for.
/// First: until the picture is sharp, for what it lacks. Second: the same for what nobody sees missing, and once it is
/// sharp, for what it lacks and for what is loaded ahead: with 256 KB there, 40 MB of a visit came twice. Third: once it
/// is sharp, for what nobody sees missing.
const GAPS: [u64; 3] = [16 << 10, 40 << 10, 256 << 10];
/// A request for what is wanted takes its missing neighbours in the file along, up to so many bytes in all, and no more than
/// come in so many seconds. The picture asks for neighbours one after another, and a server counts requests: a first visit
/// took 4,600 of them in release 52. First: until the picture is sharp, and only what is needed from here anyway, see
/// `NEEDED`. Second: once it is sharp, whatever is to be on the disk. Replayed with this, that visit takes about 3,000, and
/// 8 to 9 MB more come before the picture is sharp.
const ALONG: [(u64, f64); 2] = [(128 << 10, 0.01), (256 << 10, 0.05)];
/// Metres at which a metre of error is needed in a picture of 1,434 rows, as in `REACH` for 1,964.
const NEEDED: f32 = 0.73 * REACH;
/// Once the picture is sharp, so many requests at once for what nobody sees missing. The streamer asks for a hundred
/// pieces at a time and for the next ones as these come: with more requests each would go alone. With 8 beside what is
/// loaded ahead, all that is near was here 2 to 5 s later than with 8 alone; with 16 it is here as early.
const UNSEEN: usize = 16;
/// Until the picture is sharp, a request is as large as what comes in so many times the wait for an answer.
const WAITS: [f64; 2] = [4.0, 8.0];
/// While anything is wanted, pieces ahead go into one request if they are needed within so many seconds of each other.
const TOGETHER: f32 = 4.0;
/// Of the pieces that nobody sees missing yet, among so many of the most urgent the one goes first whose request brings
/// the most of them. One that lies alone waits a little, and by then its neighbours are often wanted too. In the picture
/// that would leave the lonely ones to the very end, so there the most urgent one goes first.
const CHOICE: usize = 300;
/// Metres at which a metre of error is wanted away. As in the streamer.
pub const REACH: f32 = 1_000.0;
/// Metres a second that the flight ahead is planned for, at least.
const SPEED: f32 = 100.0;
/// Zones that stand at most so many cells away, to each side, are loaded ahead and no others: the
/// 5 x 5 cells around the player.
pub const AROUND: i32 = 2;
/// Before trying again after a request that failed, in seconds.
const PAUSES: [f64; 5] = [1.0, 2.0, 4.0, 8.0, 15.0];
/// So often may a server say that it has another file or none. Answers within so many seconds of
/// each other count once.
const OTHERS: u8 = 2;
const AT_ONCE: f64 = 0.5;
/// So often may a piece come damaged.
const DAMAGED: u8 = 5;
/// One that comes again and again is thrown away sooner than it is of use, and the line has better to do. The
/// first time it comes again at once, and then after so many seconds and always twice as many, up to the last.
const REPEATS: [f64; 2] = [1.0, 32.0];
/// What leaves the picture so many pixels wrong goes even before the coarse look of other zones: it is what one
/// has to see to fly. The streamer gives such pixels as a negative rank.
const HURRIES: f32 = -stream::follow::SLOW_PX;
/// The rank of the ground and the walls round the player: before all that one sees, or whoever lands hangs in the air.
/// After a pause that the server asked for, 292 other requests once went first. `Feet` asks for a few pages at a time.
pub const GROUND: f32 = -1e9;
/// The same for ground that nobody waits for yet, but that somebody may stand on in a moment.
pub const GROUND_SOON: f32 = -1e8;
/// While somebody waits for ground, nothing else begins, so that it has the line to itself, but no longer than so many
/// seconds: an answer that hangs mustn't hold up the world.
const ALONE: f64 = 1.5;
/// Ground never waits until another request ends: it may have so many more at once than anything else.
const FOR_GROUND: usize = 8;
/// After so many seconds without coming it counts as new.
const NEW_AGAIN: f64 = 120.0;
/// So often in a row may answers for a piece end as if all were well, and bring none.
const SHORT: u8 = 5;
/// And so often may that happen to a file of which nothing at all comes in between. Twice as often:
/// one bad piece alone isn't a bad file.
const ALL_SHORT: u8 = 2 * SHORT;
/// A file that was given up may come back: a release was just being uploaded, or the server had a
/// bad hour. So long after giving up, one piece of it is asked for, and then again and again, in
/// seconds. If it comes, the whole file loads as before.
const TRIES: [f64; 4] = [30.0, 60.0, 120.0, 300.0];

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Piece {
    /// Where it lies in the file.
    pub at: u64,
    pub len: u32,
    /// Encloses everything in it, in the zone's metres.
    pub ball: [f32; 4],
    /// Metres of error as long as it isn't there.
    pub error: f32,
    /// Belongs to the coarse look of its zone, which comes before anything else.
    pub first: bool,
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum State {
    Missing,
    Asked,
    Here,
    /// It came damaged too often.
    Broken,
}

/// One zone's file.
#[derive(Default)]
struct File {
    pieces: Vec<Piece>,
    states: Vec<State>,
    /// By piece: how soon the streamer needs it, least first. `INFINITY`: it didn't ask.
    wanted: Vec<f32>,
    /// By piece: in how many seconds one could be there. Below zero: first of all.
    ahead: Vec<f32>,
    damaged: Vec<u8>,
    /// The middles of the places where the zone stands, in metres from where the flight began.
    places: Vec<[f32; 3]>,
    /// Where its models stand. None: nobody has said, so they stand everywhere in it.
    spots: Option<Spots>,
    /// After failures: how many in a row, and nothing is asked before this time.
    failed: usize,
    not_before: f64,
    /// By piece: among the first to be needed that fit on disk together.
    fits: Vec<bool>,
    /// By piece: the picture needs it from where the camera is, see `NEEDED`.
    needed: Vec<bool>,
    /// By piece: the request that has it now took it along, see `ALONG`.
    rides: Vec<bool>,
    /// By piece: when the streamer last used it, in seconds. Below zero: never.
    used: Vec<f32>,
    /// By piece: it was here at some time on this visit, so to load it would be to load it again.
    came: Vec<bool>,
    /// By piece: the second store has it, so the line isn't needed for it. Only without a disk.
    stashed: Vec<bool>,
    /// By piece: how often it came lately, and when last, in seconds.
    often: Vec<(u8, f64)>,
    /// By piece: the number of the request that has it now, or had it last.
    asked_by: Vec<u32>,
    /// How often the server didn't have the file that it should, and when that last was.
    others: (u8, f64),
    /// By piece, and for the whole file: how many answers in a row ended well and brought nothing.
    /// Of answers that end together the file counts one.
    short: Vec<u8>,
    all_short: u8,
    /// It was given up, and this is how it is tried again.
    trial: Option<Trial>,
    /// The zone is just being opened, so what is on disk of it is about to be read.
    opens: bool,
    /// It stands in the 5 x 5 cells round the camera, or how many cells away the nearest one is.
    is_around: bool,
    away: f32,
}

#[derive(Default)]
struct Trial {
    times: usize,
    /// When the next one is due.
    at: f64,
    /// The number of the request that is under way for it, or 0.
    number: u32,
}

impl File {
    /// Nothing more comes of this file. Returns the pieces that somebody waits for.
    fn give_up(&mut self, now: f64) -> Vec<usize> {
        self.others.0 = OTHERS;
        self.trial = Some(Trial {
            at: now + TRIES[0],
            ..Trial::default()
        });
        let missing = (0..self.pieces.len()).filter(|&i| self.states[i] != State::Here);
        self.give_up_these(missing.collect())
    }

    fn give_up_these(&mut self, mut pieces: Vec<usize>) -> Vec<usize> {
        for &i in &pieces {
            self.states[i] = State::Broken;
        }
        pieces.retain(|&i| std::mem::replace(&mut self.wanted[i], f32::INFINITY) < f32::INFINITY);
        pieces
    }

    /// It came so often lately that it has to wait.
    fn rests(&self, piece: usize, now: f64) -> bool {
        let (times, last) = self.often[piece];
        let [first, most] = REPEATS;
        !self.stashed[piece]
            && times > 1
            && now < last + (first * f64::from(times - 2).exp2()).min(most)
    }

    /// The smallest piece that a trial can ask for: of the coarse look, if that isn't whole.
    fn to_try(&self) -> Option<usize> {
        let lacks = |&i: &usize| self.states[i] == State::Broken && self.damaged[i] < DAMAGED;
        let worth = |&i: &usize| (!self.pieces[i].first, self.pieces[i].len);
        (0..self.pieces.len()).filter(lacks).min_by_key(worth)
    }

    /// It can be had again. What came damaged too often stays given up.
    fn is_back(&mut self) {
        (self.trial, self.others, self.all_short) = (None, (0, 0.0), 0);
        self.short.fill(0);
        for (state, &damaged) in self.states.iter_mut().zip(&self.damaged) {
            if *state == State::Broken && damaged < DAMAGED {
                *state = State::Missing;
            }
        }
    }

    /// What a piece is that isn't here any more. Of a file that was given up nothing can come.
    fn without(&self) -> State {
        match self.others.0 < OTHERS {
            true => State::Missing,
            false => State::Broken,
        }
    }
}

/// A part of a file to ask for.
#[derive(Clone, Debug, PartialEq)]
pub struct Fetch {
    pub zone: usize,
    /// No other request has this number.
    pub number: u32,
    pub pieces: Range<usize>,
    /// First byte, and the one after the last.
    pub bytes: Range<u64>,
    pub wanted: bool,
    /// All of it lies in the second store.
    pub stashed: bool,
    pub why: Why,
}

/// A request under way over the line.
struct Coming {
    number: u32,
    /// Bytes that are still to come of it: of what was asked for, and of what rides along.
    left: u64,
    rides: u64,
    wanted: bool,
    /// Somebody sees that it is missing.
    is_seen: bool,
}

#[derive(Default)]
pub struct Line {
    files: Vec<File>,
    /// Zone and piece of everything that is wanted and has no request yet.
    waiting: Vec<(usize, usize)>,
    /// Zone and piece of what to load ahead, last first.
    order: Vec<(usize, usize)>,
    /// Requests under way: wanted, ahead.
    running: [usize; 2],
    /// Bytes a second, and seconds until the first byte of an answer when none waits behind others, see `answered`.
    rate: f64,
    first_byte: f64,
    /// When that was last seen, and since when nothing is under way that went ahead, while it is looked for again.
    known_at: f64,
    looks: Option<f64>,
    /// Bytes on disk for what is loaded ahead. 0: nothing is.
    room: u64,
    /// `GAPS`, or what a test asks for.
    gaps: [u64; 3],
    /// See `gently`.
    gently: bool,
    /// See `holds_at_most`. 0: as much as the line fills.
    most_coming: u64,
    /// The visit has downloaded too much.
    limit: Limit,
    /// Requests made so far.
    asked: u32,
    /// Bytes that may still come until the limit, and bytes of all requests under way.
    left: u64,
    on_way: u64,
    /// Requests under way over the line.
    coming: Vec<Coming>,
    /// Requests under way for ground that somebody waits for, and when the first of them began.
    grounds: (Vec<u32>, f64),
    /// The next request would go past the limit.
    full: bool,
    /// Something that was loaded ahead isn't here any more, and is in no line.
    lacks: bool,
    /// When `next` was last asked, in seconds, and whether something had to wait because it came too often.
    now: f64,
    held_back: bool,
    /// Until then somebody waits for the first view.
    view_until: f64,
    /// Something was wanted until a moment ago, see `QUIET`.
    waits_until: f64,
    /// Until then zones are being opened, and nothing is loaded ahead beside that.
    open_until: f64,
    /// Zones are being opened that the first picture shows.
    fronts: bool,
    /// Somebody waits for the picture to get sharp: see `sharpens`.
    sharpens: bool,
    /// See `takes_along` and `flies`.
    along: bool,
    flies: bool,
    /// The server has asked for a pause.
    paused: bool,
}

/// What a look for the next piece met on its way: one that would be too much, and one that came too often.
#[derive(Default)]
struct Looked {
    too_much: Cell<bool>,
    held_back: Cell<bool>,
}

/// Can this piece be asked for now, with so many bytes left?
fn may_ask_now(
    files: &[File],
    paused: bool,
    &&(z, i): &&(usize, usize),
    now: f64,
    left: u64,
    looked: &Looked,
) -> bool {
    let f = &files[z];
    // The second store can be read while the line is broken.
    let ready = f.stashed[i] || !paused && f.not_before <= now;
    let asks = f.states[i] == State::Missing && ready;
    let rests = asks && f.rests(i, now);
    looked.held_back.set(looked.held_back.get() || rests);
    let asks = asks && !rests;
    // Near the limit a small piece may still come where a larger one can't.
    let small = f.stashed[i] || f.pieces[i].len as u64 <= left;
    looked.too_much.set(looked.too_much.get() || asks && !small);
    asks && small
}

/// The cell that a place lies in, east and south from the middle one. On the border between two it's the
/// outer one, as in `stream::WorldPos::from_metres`.
pub fn cell_of(place: &[f32; 3]) -> [i32; 2] {
    [place[0], place[2]].map(|m| (m / CELL_METRES).round() as i32)
}

/// Places of a zone that can be the nearest one to anything in it.
const NEAREST: usize = 4;

impl Line {
    /// For a world with so many kinds of zone. None of their files is known yet.
    pub fn new(zones: usize) -> Line {
        Line {
            files: (0..zones).map(|_| File::default()).collect(),
            left: u64::MAX,
            gaps: GAPS,
            ..Line::default()
        }
    }

    /// Adds a zone's file. Pieces lie in the order of the file. `here`: what is there already.
    pub fn add(&mut self, zone: usize, pieces: Vec<Piece>, here: &[bool], places: Vec<[f32; 3]>) {
        debug_assert!(pieces.is_sorted_by_key(|p| p.at));
        let n = pieces.len();
        let state = |i| match here.get(i) {
            Some(true) => State::Here,
            _ => State::Missing,
        };
        self.files[zone] = File {
            states: (0..n).map(state).collect(),
            wanted: vec![f32::INFINITY; n],
            ahead: vec![f32::INFINITY; n],
            damaged: vec![0; n],
            short: vec![0; n],
            fits: vec![false; n],
            needed: vec![false; n],
            rides: vec![false; n],
            used: vec![-1.0; n],
            came: (0..n).map(|i| here.get(i) == Some(&true)).collect(),
            stashed: vec![false; n],
            often: vec![(0, 0.0); n],
            asked_by: vec![0; n],
            pieces,
            places,
            ..File::default()
        };
    }

    /// Where the models of a zone stand that was just added. The next `aim` knows.
    pub fn stands(&mut self, zone: usize, spots: Option<Spots>) {
        self.files[zone].spots = spots;
    }

    /// The zone is being opened, or that failed. [`Line::add`] ends it too.
    pub fn opens(&mut self, zone: usize, opens: bool) {
        self.files[zone].opens = opens;
    }

    pub fn pieces(&self, zone: usize) -> &[Piece] {
        &self.files[zone].pieces
    }

    pub fn is_here(&self, zone: usize, piece: usize) -> bool {
        self.files[zone].states[piece] == State::Here
    }

    /// Is this a piece of the zone's coarse look?
    pub fn is_first(&self, zone: usize, piece: usize) -> bool {
        self.files[zone].pieces[piece].first
    }

    pub fn is_broken(&self, zone: usize, piece: usize) -> bool {
        self.files[zone].states[piece] == State::Broken
    }

    /// Bytes that are still missing, of everything or of the zones' coarse looks.
    pub fn missing(&self, first: bool) -> u64 {
        let all = self
            .files
            .iter()
            .flat_map(|f| f.pieces.iter().zip(&f.states));
        all.filter(|(p, s)| **s != State::Here && (p.first || !first))
            .map(|(p, _)| p.len as u64)
            .sum()
    }

    /// The streamer needs a piece; the least `rank` comes first. Asking again may only hurry it.
    pub fn want(&mut self, zone: usize, piece: usize, rank: f32) {
        let f = &mut self.files[zone];
        if matches!(f.states[piece], State::Here | State::Broken) {
            return;
        }
        if f.wanted[piece] == f32::INFINITY && f.states[piece] == State::Missing {
            self.waiting.push((zone, piece));
        }
        f.wanted[piece] = f.wanted[piece].min(rank);
    }

    /// Fetches at most so many bytes that nobody wants between two pieces.
    pub fn set_gap(&mut self, bytes: u64) {
        self.gaps = [bytes; 3];
    }

    /// Four requests go ahead at once at most, of 4 MB, and none beside what is wanted. A line that is always full brings all
    /// sooner, but a hot phone draws its pictures late while files stream in.
    pub fn gently(&mut self, gently: bool) {
        self.gently = gently;
    }

    /// No request goes while so many bytes are still coming, and none is larger than half of that. What has come of a request lies
    /// in memory until its end, so this is also the most that downloads take there. 0: no such limit.
    pub fn holds_at_most(&mut self, bytes: u64) {
        self.most_coming = bytes;
    }

    /// How much of what is loaded ahead has room on disk.
    pub fn set_room(&mut self, bytes: u64) {
        self.room = bytes;
        if bytes == 0 {
            self.order.clear();
            // Nobody waits for what won't come by itself any more.
            self.files.iter_mut().for_each(|f| f.fits.fill(false));
        }
    }

    /// The server has asked for a pause, or it's over. Meanwhile only the second store is read.
    pub fn pause(&mut self, is: bool) {
        self.paused = is;
    }

    /// This visit has downloaded too much: from now on nothing comes twice by itself, or nothing
    /// comes at all.
    pub fn set_limit(&mut self, limit: Limit) {
        self.limit = limit;
        let files = &self.files;
        self.order.retain(|&(z, i)| !files[z].came[i]);
    }

    /// So many bytes may still come. Nothing is asked for that would bring more, so nothing has to be
    /// broken off.
    pub fn set_left(&mut self, bytes: u64) {
        self.left = bytes;
    }

    /// Until then, in seconds, somebody waits for the first view. What it shows gets the whole line, and
    /// something is loaded ahead only while nothing at all is under way.
    pub fn view_first(&mut self, until: f64) {
        self.view_until = until;
    }

    /// Somebody waits until the first picture is sharp. Then the requests stay small, whatever that costs: with larger
    /// ones, that share the line with what is missing, it took 4 to 8 seconds longer at 50 Mbit/s.
    pub fn sharpens(&mut self, is: bool) {
        self.sharpens = is;
    }

    /// Requests for what is wanted take neighbours along: see `ALONG`.
    pub fn takes_along(&mut self, is: bool) {
        self.along = is;
    }

    /// One can fly where the camera is. Until then, and after each jump, nothing rides along.
    pub fn flies(&mut self, is: bool) {
        self.flies = is;
    }

    /// Zones are being opened that the first picture shows, so they get most of the line.
    pub fn fronts_first(&mut self, is: bool) {
        self.fronts = is;
    }

    /// Zones are being opened. Until that time, in seconds, they get the line, together with what is wanted:
    /// a zone that isn't open shows only its far shape.
    pub fn open_first(&mut self, until: f64) {
        self.open_until = until;
    }

    /// Nothing is under way, and all that could be asked for would bring more than may come.
    pub fn is_full(&self) -> bool {
        self.full && self.running == [0, 0]
    }

    /// Says once whether something that was loaded ahead has to be planned anew.
    pub fn lacks(&mut self) -> bool {
        std::mem::take(&mut self.lacks)
    }

    /// Plans what to load ahead for a camera at `eye`, which flies `speed` metres a second: every zone's
    /// coarse look, and all of the zones around. No more than fits on disk, so that nothing is loaded
    /// ahead only to be thrown away. Of the zones further out comes only what is wanted.
    pub fn aim(&mut self, eye: [f32; 3], speed: f32) {
        if self.room == 0 {
            return;
        }
        let speed = speed.max(SPEED);
        let here = cell_of(&eye);
        let (mut all, mut ids) = (Vec::new(), Vec::new());
        for (z, f) in self.files.iter_mut().enumerate() {
            let is_around = f.places.iter().any(|p| {
                let cell = cell_of(p);
                (0..2).all(|k| (cell[k] - here[k]).abs() <= AROUND)
            });
            let flat = |p: &[f32; 3]| (p[0] - eye[0]).hypot(p[2] - eye[2]) / CELL_METRES;
            let nearest = f.places.iter().map(flat).fold(f32::INFINITY, f32::min);
            (f.is_around, f.away) = (is_around, nearest);
            // A kind of zone may stand in hundreds of places.
            let apart = |p: &[f32; 3]| (0..3).map(|k| (p[k] - eye[k]).powi(2)).sum::<f32>();
            let mut places = f.places.clone();
            if places.len() > NEAREST {
                places.select_nth_unstable_by(NEAREST, |a, b| apart(a).total_cmp(&apart(b)));
                places.truncate(NEAREST);
            }
            let spots = f.spots.as_ref().filter(|_| is_around);
            let mut told = spots.map(|s| s.near(eye, &places)).into_iter().flatten().peekable();
            for (i, p) in f.pieces.iter().enumerate() {
                let told = told.next_if(|t| t.0 == i);
                if !is_around && !p.first {
                    (f.fits[i], f.ahead[i], f.needed[i]) = (false, f32::INFINITY, false);
                    continue;
                }
                let away = |place: &[f32; 3]| {
                    let d: f32 = (0..3)
                        .map(|k| (place[k] + p.ball[k] - eye[k]).powi(2))
                        .sum();
                    d.sqrt() - p.ball[3]
                };
                let near = match told {
                    Some((_, near)) => near,
                    None => Near {
                        metres: places.iter().map(away).fold(f32::INFINITY, f32::min),
                        size: 1.0,
                    },
                };
                f.needed[i] = p.error > 0.0 && near.metres <= NEEDED * p.error;
                // The coarse looks of the zones around, then the rest of them, and then the coarse looks of
                // the others, the nearest first.
                let turn: u8 = match (is_around, p.first) {
                    (true, true) => 0,
                    (true, false) => 1,
                    _ => 2,
                };
                f.ahead[i] = match turn {
                    0 => -p.error,
                    1 => (near.metres - REACH * p.error).max(0.0) * near.size / speed,
                    _ => nearest,
                };
                // Of two that are needed at the same time, the coarser one comes first: without it the
                // finer one can't show.
                let key = [
                    turn as u32,
                    rising(f.ahead[i]),
                    !rising(p.error),
                    ids.len() as u32,
                ];
                all.push(key.iter().fold(0, |k, &v| k << 32 | v as u128));
                ids.push((z, i));
            }
        }
        // One number each, because there are tens of thousands.
        all.sort_unstable();
        let mut left = self.room;
        self.order.clear();
        let mut is_far = false;
        for key in all {
            let (turn, (z, i)) = ((key >> 96) as u8, ids[key as u32 as usize]);
            if turn == 2 && !std::mem::replace(&mut is_far, true) {
                left = left.min(FAR_MOST[0]);
            }
            let f = &mut self.files[z];
            left = left.saturating_sub(f.pieces[i].len as u64);
            f.fits[i] = left > 0;
            let again = self.limit != Limit::None && f.came[i];
            // One that is under way is in it too: its request may fail.
            let to_come = matches!(f.states[i], State::Missing | State::Asked);
            if left > 0 && to_come && !again {
                self.order.push((z, i));
            }
        }
        self.order.reverse();
    }

    /// How many bytes it takes to open a zone, without its tables. None: it isn't open.
    pub fn opening(&self, zone: usize) -> Option<u64> {
        let pieces = &self.files[zone].pieces;
        let first = pieces.iter().filter(|p| p.first).map(|p| p.len as u64);
        Some(pieces.first()?.at + first.sum::<u64>())
    }

    /// Nothing is on its way or waits for its turn.
    pub fn is_idle(&self) -> bool {
        let asks = |&(z, i): &(usize, usize)| self.files[z].states[i] == State::Missing;
        self.running == [0, 0] && !self.waiting.iter().any(asks) && self.rest().all(|r| r[1] == 0)
    }

    /// Bytes of each zone in the 5 x 5 that are still to come by themselves: of its coarse look, and of
    /// everything that has room on disk. The third is how much that is in all.
    pub fn rest(&self) -> impl Iterator<Item = [u64; 3]> {
        self.files.iter().map(|f| {
            let mut sums = [0; 3];
            let near = if f.is_around { &f.fits[..] } else { &[] };
            for (i, ((p, s), &fits)) in f.pieces.iter().zip(&f.states).zip(near).enumerate() {
                let again = self.limit != Limit::None && f.came[i];
                let missing = fits && !again && !matches!(s, State::Here | State::Broken);
                for (sum, counts) in sums.iter_mut().zip([missing && p.first, missing, fits]) {
                    *sum += if counts { p.len as u64 } else { 0 };
                }
            }
            sums
        })
    }

    /// What the loading screen says of each zone, all but its front: bytes that have to be here before one can fly, how many of those
    /// are missing, how much of the file is here in all, and how much it has. Of a zone further out one needs its coarse look, and what
    /// the picture has asked for.
    pub fn visit(&self) -> impl Iterator<Item = [u64; 4]> {
        self.files.iter().map(|f| {
            let mut sums = [0; 4];
            for (i, (p, s)) in f.pieces.iter().zip(&f.states).enumerate() {
                let asked = f.wanted[i] < f32::INFINITY || f.used[i] >= 0.0;
                let needs = f.fits[i] || asked && *s != State::Broken;
                let missing = needs && matches!(s, State::Missing | State::Asked);
                for (sum, counts) in sums.iter_mut().zip([needs, missing, *s == State::Here, true]) {
                    *sum += if counts { p.len as u64 } else { 0 };
                }
            }
            sums
        })
    }

    /// Bytes that the picture wants of zones outside the 5 x 5 and that aren't here yet: `rest` says nothing of them.
    pub fn wanted_far(&self) -> u64 {
        let far = self.files.iter().filter(|f| !f.is_around);
        let all = far.flat_map(|f| f.pieces.iter().zip(&f.states).zip(&f.wanted));
        all.filter(|((_, s), w)| matches!(s, State::Missing | State::Asked) && **w < f32::INFINITY)
            .map(|((p, _), _)| p.len as u64)
            .sum()
    }

    /// Every piece is here, also those that need more room than there may be.
    pub fn is_whole(&self) -> bool {
        let here = |s: &State| matches!(s, State::Here | State::Broken);
        self.files.iter().all(|f| f.states.iter().all(here))
    }

    /// The streamer has just had a piece.
    pub fn used(&mut self, zone: usize, piece: usize, now: f64) {
        if let Some(u) = self.files[zone].used.get_mut(piece) {
            *u = now as f32;
        }
    }

    /// What a piece on disk is worth, up to 1: whether it is among the first to be needed, or how
    /// lately it was used.
    pub fn worth(&self, zone: usize, piece: usize, now: f64) -> f32 {
        let f = &self.files[zone];
        if f.pieces.is_empty() {
            // From an earlier visit. Nobody has come near the zone on this one.
            return if f.opens { 1.0 } else { 0.5 };
        }
        match (f.fits.get(piece), f.used.get(piece)) {
            // What only looks better from afar goes first, and of that the farthest.
            (Some(true), _) if !f.is_around => 0.5 + 0.4 / (1.0 + f.away),
            (Some(true), _) => 1.0,
            (_, Some(&at)) if at >= 0.0 => 0.5 / (1.0 + (now as f32 - at).max(0.0) / 60.0),
            _ => 0.0,
        }
    }

    /// What a zone's front and tables on disk are worth. Nothing of the zone can be used without them, so
    /// they go after its last piece: never while any of it is needed, and else by when it was left.
    pub fn worth_open(&self, zone: usize, now: f64) -> f32 {
        let f = &self.files[zone];
        if f.opens || f.is_around && f.fits.contains(&true) {
            return 2.0;
        }
        let all = (0..f.pieces.len().max(1)).map(|i| self.worth(zone, i, now));
        all.fold(0.0, f32::max) * 1.01 + 1e-6
    }

    pub fn is_asked(&self, zone: usize, piece: usize) -> bool {
        self.files[zone].states[piece] == State::Asked
    }

    /// What to ask for now, if there is a free request for it. `now` is in seconds.
    pub fn next(&mut self, now: f64) -> Option<Fetch> {
        (self.full, self.now, self.held_back) = (false, now, false);
        if self.limit == Limit::Stop {
            return None;
        }
        if let Some(fetch) = self.try_again(now) {
            return Some(fetch);
        }
        let files = &self.files;
        self.waiting
            .retain(|&(z, i)| files[z].states[i] == State::Missing);
        if !self.waiting.is_empty() || self.coming.iter().any(|c| c.wanted) {
            self.waits_until = now + QUIET;
        }
        let left = self.left.saturating_sub(self.on_way);
        let looked = Looked::default();
        let may = |w: &&(usize, usize)| may_ask_now(files, self.paused, w, now, left, &looked);
        // The coarse look of every zone comes before anything fine, but not before what one has to see to fly.
        let mut coarse = self
            .order
            .iter()
            .rev()
            .take_while(|&&(z, i)| files[z].pieces[i].first);
        let coarse = coarse.find(may);
        let soonest = self.waiting.iter().filter(may);
        let soonest = soonest.min_by(|a, b| {
            let rank = |w: &&(usize, usize)| files[w.0].wanted[w.1];
            rank(a).total_cmp(&rank(b))
        });
        self.held_back = looked.held_back.get();
        let hurries = |&(z, i): &(usize, usize)| files[z].wanted[i] <= HURRIES;
        if let Some(&(z, i)) = coarse.filter(|_| !soonest.is_some_and(hurries)) {
            return self.ask(z, i, false);
        }
        if let Some(&(z, i)) = soonest {
            let by_line = |&&(z, i): &&(usize, usize)| !files[z].stashed[i];
            if !self.may_ask(z, i, true) {
                // What the second store has needs no line.
                let mut stashed = self.waiting.iter().filter(may).filter(|w| !by_line(w));
                return match stashed.next().copied() {
                    Some((z, i)) => self.ask(z, i, true),
                    None => self.fill(now, &looked),
                };
            }
            let (z, i) = match files[z].wanted[i] < 0.0 || files[z].stashed[i] {
                true => (z, i),
                false => {
                    let all = self.waiting.iter().filter(may).filter(by_line);
                    self.best_of(all.copied().collect()).unwrap_or((z, i))
                }
            };
            return self.ask(z, i, true);
        }
        if now < self.open_until {
            return None;
        }
        let is_enough = match self.gently {
            true => now < self.view_until && self.running != [0, 0],
            false => self.somebody_waits() && (self.is_filled() || self.is_looking()),
        };
        if is_enough {
            return None;
        }
        self.ask_ahead(now, &looked)
    }

    /// Everything wanted that may be asked for is under way, and more waits. That is often only a hundred small pieces, and
    /// whoever loads just these waits for the server more than for the line: at 50 Mbit/s and 0.1 s it stood
    /// three quarters empty for 20 s. So what comes in any case fills the rest, in large requests.
    fn fill(&mut self, now: f64, looked: &Looked) -> Option<Fetch> {
        if self.gently || now < self.open_until || self.is_filled() || self.is_looking() {
            return None;
        }
        self.ask_ahead(now, looked)
    }

    /// The next one of what is loaded ahead.
    fn ask_ahead(&mut self, now: f64, looked: &Looked) -> Option<Fetch> {
        let files = &self.files;
        // One that is only asked for stays: if its request fails, it has to come again by itself.
        let over = |&(z, i): &(usize, usize)| {
            let s: State = files[z].states[i];
            matches!(s, State::Here | State::Broken)
        };
        while self.order.last().is_some_and(over) {
            self.order.pop();
        }
        let left = self.left.saturating_sub(self.on_way);
        let may = |w: &&(usize, usize)| may_ask_now(files, self.paused, w, now, left, looked);
        let next = self.order.iter().rev().find(may).copied();
        self.held_back = looked.held_back.get();
        self.full = next.is_none() && looked.too_much.get();
        let (z, i) = next?;
        self.ask(z, i, false)
    }

    /// Something is wanted that came too often lately, so somebody has to look again soon.
    pub fn holds_back(&self) -> bool {
        self.held_back
    }

    /// Is this request only to see whether a file that was given up is back?
    pub fn is_trial(&self, fetch: &Fetch) -> bool {
        let trial = self.files[fetch.zone].trial.as_ref();
        trial.is_some_and(|t| t.number == fetch.number)
    }

    /// Is a file that was given up due to be tried again?
    pub fn may_try(&self, now: f64) -> bool {
        let due = |t: &Trial| t.number == 0 && t.at <= now;
        self.limit != Limit::Stop && self.files.iter().filter_map(|f| f.trial.as_ref()).any(due)
    }

    /// The browser is online again, so all that was given up is worth a try now.
    pub fn try_now(&mut self) {
        for t in self.files.iter_mut().filter_map(|f| f.trial.as_mut()) {
            (t.times, t.at) = (0, 0.0);
        }
    }

    /// One piece of a file that was given up, if its time has come.
    fn try_again(&mut self, now: f64) -> Option<Fetch> {
        if self.paused || self.running[1] >= REQUESTS[1] || !self.may_try(now) {
            return None;
        }
        let left = self.left.saturating_sub(self.on_way);
        for (zone, f) in self.files.iter_mut().enumerate() {
            let Some(piece) = f.to_try() else { continue };
            let bytes = f.pieces[piece].at..f.pieces[piece].at + f.pieces[piece].len as u64;
            let len = bytes.end - bytes.start;
            let due = |t: &&mut Trial| t.number == 0 && t.at <= now && len <= left;
            let Some(trial) = f.trial.as_mut().filter(due) else {
                continue;
            };
            self.asked += 1;
            trial.number = self.asked;
            f.states[piece] = State::Asked;
            f.asked_by[piece] = self.asked;
            self.on_way += len;
            self.running[1] += 1;
            return Some(Fetch {
                zone,
                number: self.asked,
                pieces: piece..piece + 1,
                bytes,
                wanted: false,
                stashed: false,
                why: match f.came[piece] {
                    true => Why::AheadAgain,
                    false => Why::Ahead,
                },
            });
        }
        None
    }

    /// Which of these wanted pieces to begin the next request with: see `CHOICE`.
    fn best_of(&self, mut all: Vec<(usize, usize)>) -> Option<(usize, usize)> {
        let rank = |w: &(usize, usize)| self.files[w.0].wanted[w.1];
        if all.len() > CHOICE {
            all.select_nth_unstable_by(CHOICE, |a, b| rank(a).total_cmp(&rank(b)));
            all.truncate(CHOICE);
        }
        all.sort_unstable_by(|a, b| rank(a).total_cmp(&rank(b)));
        let mut seen: Vec<(usize, Range<usize>)> = Vec::new();
        let mut best = (0, None);
        for (z, i) in all {
            if seen
                .iter()
                .any(|(zone, run)| *zone == z && run.contains(&i))
            {
                continue;
            }
            let run = self.run_of(z, i, true);
            let f = &self.files[z];
            let is_wanted = |&k: &usize| f.wanted[k] < f32::INFINITY;
            let lens = run.clone().filter(is_wanted).map(|k| f.pieces[k].len);
            let bytes: u64 = lens.map(u64::from).sum();
            if bytes > best.0 {
                best = (bytes, Some((z, i)));
            }
            seen.push((z, run));
        }
        best.1
    }

    /// Is somebody waiting for a zone to open or for the first picture to get sharp?
    fn is_urgent(&self) -> bool {
        self.sharpens || self.now < self.open_until
    }

    /// Is there a free request, and does the line have room for more?
    fn may_ask(&self, zone: usize, piece: usize, wanted: bool) -> bool {
        let is_ground = wanted && self.files[zone].wanted[piece] <= GROUND_SOON;
        let most = match self.fronts && wanted {
            _ if is_ground => REQUESTS[0] + FOR_GROUND,
            true => BESIDE_FRONTS,
            false => REQUESTS[!wanted as usize],
        };
        let (grounds, since) = &self.grounds;
        let waits = !grounds.is_empty() && self.now - since < ALONE;
        if waits && !is_ground && !self.files[zone].stashed[piece] {
            return false;
        }
        let coming = self.under_way(true);
        // What is missing in the picture never waits for that.
        let f = &self.files[zone];
        let may_wait = wanted && f.wanted[piece] >= 0.0 && !f.stashed[piece];
        let unseen = self
            .coming
            .iter()
            .filter(|c| c.wanted && !c.is_seen)
            .count();
        let most_unseen = if self.gently { GENTLY.0 } else { UNSEEN };
        let too_many = !self.is_urgent() && unseen >= most_unseen;
        let is_full = may_wait && (coming >= self.enough() || too_many);
        let enough = match self.somebody_waits() {
            true => self.fills_now(),
            false => (self.rate * (self.first_byte * AHEAD[1]).max(AHEAD[0])) as u64,
        };
        let is_short = !wanted && !self.gently && self.under_way(false) < enough;
        let most = if is_short { MORE_AHEAD } else { most };
        let holds = self.most_coming == 0 || self.on_way + LEAST <= self.most_coming;
        self.running[!wanted as usize] < most && !is_full && holds
    }

    /// A piece and its neighbours that go into one request with it.
    fn run_of(&self, zone: usize, piece: usize, wanted: bool) -> Range<usize> {
        let (left, now) = (self.left.saturating_sub(self.on_way), self.now);
        let f = &self.files[zone];
        let stashed = f.stashed[piece];
        let is_urgent = self.is_urgent();
        // Then the nearest come first, and nothing from far away goes with them.
        let nearest = !wanted && if self.gently { is_urgent } else { self.somebody_waits() };
        // All answers under way share the line alike, so what comes along would hold up the ground.
        let is_ground = wanted && f.wanted[piece] <= GROUND_SOON;
        let gap = match (stashed, is_urgent, wanted) {
            // From the second store nothing comes along that nobody wants.
            (true, ..) => 0,
            (_, _, true) => self.gaps[!is_urgent as usize + (f.wanted[piece] >= 0.0) as usize],
            (_, true, _) => self.gaps[0],
            _ => self.gaps[1],
        };
        let most = match stashed {
            true => LEAST,
            _ if is_ground => LEAST.min(left),
            false => self.request_bytes(wanted).min(left),
        };
        let fits = |i: usize| match wanted {
            true if is_ground => f.wanted[i] <= GROUND_SOON,
            true => f.wanted[i] < f32::INFINITY,
            // The coarse looks go by themselves, or a finer piece would hold them up. All else comes in any case, and
            // what lies side by side comes together.
            false => {
                let together = !nearest || f.ahead[i] <= f.ahead[piece] + TOGETHER;
                f.fits[i] && together && f.pieces[i].first == f.pieces[piece].first
            }
        };
        // Past the first limit nothing comes twice only because it lies beside something else.
        let once = self.limit != Limit::None;
        let missing = |i: usize| {
            let again = once && f.came[i] && f.wanted[i] == f32::INFINITY;
            // One in which an answer ended goes alone, or it would hold up its neighbours.
            let alone = f.short[i] > 0 || f.short[piece] > 0;
            let same = f.stashed[i] == stashed;
            f.states[i] == State::Missing && same && !again && !alone && !f.rests(i, now)
        };
        // Where nobody waits, what is here already comes once more if that saves a request.
        let bridges = !wanted && !is_urgent && !once && !stashed && self.room > 0;
        let may_come = |i: usize| missing(i) || bridges && f.states[i] == State::Here;
        let end = |i: usize| f.pieces[i].at + f.pieces[i].len as u64;
        let (mut from, mut to) = (piece, piece + 1);
        for i in piece + 1..f.pieces.len() {
            if !may_come(i) || end(i) - f.pieces[from].at > most {
                break;
            }
            if missing(i) && fits(i) {
                to = i + 1;
            } else if end(i) - end(to - 1) > gap {
                break;
            }
        }
        for i in (0..piece).rev() {
            if !may_come(i) || end(to - 1) - f.pieces[i].at > most {
                break;
            }
            if missing(i) && fits(i) {
                from = i;
            } else if f.pieces[from].at - f.pieces[i].at > gap {
                break;
            }
        }
        from..to
    }

    /// Somebody waits for ground, or may stand on it in a moment.
    fn waits_for_ground(&self) -> bool {
        let is_ground = |&(z, i): &(usize, usize)| self.files[z].wanted[i] <= GROUND_SOON;
        !self.grounds.0.is_empty() || self.waiting.iter().any(is_ground)
    }

    /// What a request for `own` takes along too: see `ALONG`. What is wanted still has its turn as if nothing rode along: of
    /// its neighbours that are wanted a request takes all that would go into one request, or none.
    fn with_riders(&self, zone: usize, piece: usize, own: Range<usize>) -> Range<usize> {
        let f = &self.files[zone];
        let left = self.left.saturating_sub(self.on_way);
        // Near the visit's limit the bytes are for what is wanted.
        let may = self.along && self.flies && !self.gently && !self.fronts && self.limit == Limit::None && left >= MOST[1];
        // What hurries has the line to itself, and the second store costs no request.
        if !may || f.stashed[piece] || f.wanted[piece] <= HURRIES || self.waits_for_ground() {
            return own;
        }
        let (most, lasts) = ALONG[!self.sharpens as usize];
        let most = most.min((self.rate * lasts) as u64);
        let end = |i: usize| f.pieces[i].at + f.pieces[i].len as u64;
        let holds = |r: &Range<usize>| end(r.end - 1) - f.pieces[r.start].at <= most;
        // With this neighbour, if it may come.
        let with = |run: &Range<usize>, i: usize| {
            let asks = f.states[i] == State::Missing && !f.stashed[i] && f.short[i] == 0 && !f.rests(i, self.now);
            if !asks || f.short[piece] > 0 {
                return None;
            }
            let one = match f.wanted[i] < f32::INFINITY {
                true => {
                    let all = self.run_of(zone, i, true);
                    // Of a longer row the rest would come later than the whole.
                    let is_all = [all.start, all.end - 1].iter().all(|&k| self.run_of(zone, k, true) == all);
                    is_all.then_some(all)?
                }
                // The coarse looks go by themselves, and nothing comes twice only because it lies there.
                false if f.pieces[i].first || f.came[i] || !f.fits[i] => return None,
                false if self.sharpens && !f.needed[i] => return None,
                false => i..i + 1,
            };
            let both = run.start.min(one.start)..run.end.max(one.end);
            holds(&both).then_some(both)
        };
        let mut run = own;
        // One after another on both sides, so that what was asked for lies in the middle.
        loop {
            let after = (run.end < f.pieces.len() && end(run.end - 1) == f.pieces[run.end].at)
                .then(|| with(&run, run.end))
                .flatten();
            let grew = after.is_some();
            run = after.unwrap_or(run);
            let before = (run.start > 0 && end(run.start - 1) == f.pieces[run.start].at)
                .then(|| with(&run, run.start - 1))
                .flatten();
            if !grew && before.is_none() {
                return run;
            }
            run = before.unwrap_or(run);
        }
    }

    /// Fills a request with the neighbours of a piece. None if there is no free request.
    fn ask(&mut self, zone: usize, piece: usize, wanted: bool) -> Option<Fetch> {
        if !self.may_ask(zone, piece, wanted) {
            return None;
        }
        let own = self.run_of(zone, piece, wanted);
        let Range {
            start: from,
            end: to,
        } = match wanted {
            true => self.with_riders(zone, piece, own.clone()),
            false => own.clone(),
        };
        let f = &mut self.files[zone];
        let stashed = f.stashed[piece];
        let end = |i: usize| f.pieces[i].at + f.pieces[i].len as u64;
        let bytes = f.pieces[from].at..end(to - 1);
        let asked_for = end(own.end - 1) - f.pieces[own.start].at;
        self.on_way += bytes.end - bytes.start;
        // What is here already and lies between comes along once more, and nobody takes it.
        let mut again = false;
        for i in from..to {
            if f.states[i] == State::Missing {
                (f.states[i], f.asked_by[i]) = (State::Asked, self.asked + 1);
                f.rides[i] = !own.contains(&i);
                again |= f.came[i];
            }
        }
        self.running[!wanted as usize] += 1;
        self.asked += 1;
        if wanted && !stashed && f.wanted[from..to].iter().any(|w| *w <= GROUND) {
            if self.grounds.0.is_empty() {
                self.grounds.1 = self.now;
            }
            self.grounds.0.push(self.asked);
        }
        if !stashed {
            self.coming.push(Coming {
                number: self.asked,
                left: asked_for,
                rides: bytes.end - bytes.start - asked_for,
                wanted,
                is_seen: wanted && f.wanted[piece] < 0.0,
            });
        }
        Some(Fetch {
            zone,
            number: self.asked,
            pieces: from..to,
            bytes,
            wanted,
            stashed,
            why: match (wanted, again) {
                (true, false) => Why::Wanted,
                (false, false) => Why::Ahead,
                (true, true) => Why::WantedAgain,
                (false, true) => Why::AheadAgain,
            },
        })
    }

    /// So large that it lasts a while, and no larger: the most urgent one of the next moment waits for its end.
    fn request_bytes(&self, wanted: bool) -> u64 {
        let k = !wanted as usize;
        let lasts = match self.is_urgent() {
            true => self.first_byte * WAITS[k] / REQUESTS[k] as f64,
            false if self.gently && !wanted => GENTLY.2,
            false => LASTS[k],
        };
        let most = match !wanted {
            true if self.gently => GENTLY.1,
            true if self.somebody_waits() => self.fills(),
            _ => MOST[k],
        };
        let most = match self.most_coming {
            0 => most,
            all => most.min(all / 2).min(all.saturating_sub(self.on_way)).max(LEAST),
        };
        ((self.rate * lasts) as u64).clamp(LEAST, most)
    }

    /// Bytes still to come of the requests for what is wanted, or for what is loaded ahead, without what rides along: that
    /// holds up nothing that is wanted.
    fn under_way(&self, wanted: bool) -> u64 {
        let these = self.coming.iter().filter(|c| c.wanted == wanted);
        these.map(|c| c.left).sum()
    }

    /// Whether so much is under way that nothing is loaded ahead beside what is wanted.
    fn is_filled(&self) -> bool {
        let along: u64 = self.coming.iter().map(|c| c.rides).sum();
        self.under_way(true) + self.under_way(false) + along >= self.fills_now()
    }

    fn fills(&self) -> u64 {
        ((self.rate * self.first_byte * FILLS) as u64).max(LEAST)
    }

    /// So much may be under way in all. At first that is more, in more requests and not in larger ones.
    fn fills_now(&self) -> u64 {
        match self.sharpens {
            true => (self.fills() as f64 * FILLS_AT_FIRST) as u64,
            false => self.fills(),
        }
    }

    /// For the first view, or for anything else that the streamer has asked for: near things, in view or behind one.
    fn somebody_waits(&self) -> bool {
        self.sharpens
            || self.now < self.view_until
            || self.now < self.waits_until
            || !self.waiting.is_empty()
            || self.coming.iter().any(|c| c.wanted)
    }

    /// So many wanted bytes under way fill the line.
    fn enough(&self) -> u64 {
        ((self.rate * ENOUGH) as u64).max(ENOUGH_LEAST)
    }

    /// How the line does: bytes a second in all, and seconds until an answer began.
    pub fn measured(&mut self, rate: f64) {
        self.rate = match self.rate == 0.0 {
            true => rate,
            false => self.rate + (rate - self.rate) * 0.2,
        };
    }

    /// An answer began, so many seconds after it was asked for. A server sends ahead into the connection, and each answer
    /// waits behind that: from GitHub 1.2 s instead of 0.05 with much under way. That is no reason for still more, so only
    /// the shortest one counts, or one that had nothing before it.
    pub fn answered(&mut self, first_byte: f64, now: f64) {
        let was_alone = self.looks.is_some_and(|since| now - first_byte >= since);
        if self.first_byte == 0.0 || was_alone {
            (self.first_byte, self.known_at, self.looks) = (first_byte, now, None);
        } else if first_byte <= self.first_byte * AS_LONG {
            (self.first_byte, self.known_at) = (self.first_byte.min(first_byte), now);
        }
    }

    /// Nothing goes ahead for a moment, so that an answer shows how long the line is without what went ahead. With that in
    /// the way each answer takes longer than the last one, and the line may be another one by now.
    fn is_looking(&mut self) -> bool {
        if self.looks.is_none() && self.first_byte > 0.0 && self.now - self.known_at > KNOWN {
            self.looks = Some(f64::INFINITY);
        }
        let Some(since) = self.looks else {
            return false;
        };
        if since == f64::INFINITY && self.under_way(false) == 0 {
            self.looks = Some(self.now);
        }
        // Where nothing at all is under way, the next one shows it.
        !self.coming.is_empty()
    }

    #[cfg(test)]
    fn is_like(&mut self, rate: f64, first_byte: f64) {
        self.measured(rate);
        (self.first_byte, self.known_at) = (first_byte, f64::INFINITY);
    }

    /// Bytes a second that came lately, or 0 before anybody knows.
    pub fn rate(&self) -> f64 {
        self.rate
    }

    /// A piece is on disk. Says whether somebody waits for it.
    pub fn came(&mut self, zone: usize, piece: usize) -> bool {
        let f = &mut self.files[zone];
        if f.states[piece] == State::Broken {
            return false; // Its file was given up meanwhile, and whoever waited has heard so.
        }
        f.states[piece] = State::Here;
        f.came[piece] = true;
        let (by, len) = (f.asked_by[piece], f.pieces[piece].len as u64);
        if let Some(c) = self.coming.iter_mut().find(|c| c.number == by) {
            let of = if f.rides[piece] { &mut c.rides } else { &mut c.left };
            *of = of.saturating_sub(len);
        }
        // What comes from the second store says nothing about the line.
        if !f.stashed[piece] {
            let (times, last) = &mut f.often[piece];
            *times = match self.now - *last > NEW_AGAIN {
                true => 1,
                false => times.saturating_add(1),
            };
            *last = self.now;
            f.failed = 0;
            f.all_short = 0;
        }
        f.short[piece] = 0;
        if f.trial.is_some() {
            f.is_back();
            self.lacks = true;
        }
        std::mem::replace(&mut f.wanted[piece], f32::INFINITY) < f32::INFINITY
    }

    /// A piece is in the second store now, or isn't any more.
    pub fn stashed(&mut self, zone: usize, piece: usize, is: bool) {
        let f = &mut self.files[zone];
        if let Some(s) = f.stashed.get_mut(piece) {
            // The worker may have found it damaged before it was written.
            *s = is && f.damaged[piece] == 0;
        }
    }

    /// There was no room for a piece any more.
    pub fn gone(&mut self, zone: usize, piece: usize) {
        let f = &mut self.files[zone];
        if f.states.get(piece) == Some(&State::Here) {
            f.states[piece] = f.without();
            self.lacks |= f.fits[piece];
        }
    }

    /// The zone was opened anew, and these of its pieces are there.
    pub fn found(&mut self, zone: usize, here: &[bool]) {
        let f = &mut self.files[zone];
        for (state, _) in f.states.iter_mut().zip(here).filter(|(_, here)| **here) {
            if *state == State::Missing {
                *state = State::Here;
            }
        }
        f.opens = false;
    }

    /// A piece isn't what the file should hold. Says whether to give it up.
    pub fn damaged(&mut self, zone: usize, piece: usize) -> bool {
        let f = &mut self.files[zone];
        if f.states[piece] != State::Here {
            return false; // Said before, and it is on its way again or given up.
        }
        f.damaged[piece] += 1;
        f.stashed[piece] = false;
        f.often[piece].0 = 0; // It was of no use, so it doesn't wait: `DAMAGED` counts these.
        if f.damaged[piece] >= DAMAGED {
            f.states[piece] = State::Broken;
        } else {
            f.states[piece] = f.without();
        }
        let enough = f.states[piece] == State::Broken;
        self.lacks |= f.fits[piece] && !enough;
        self.wait_again(zone, piece);
        enough
    }

    /// The server has another file now or none, or it can't send parts. If it says so again, what is
    /// missing of the file is given up: parts of two files don't fit, and asking on would never end.
    /// Then returns the pieces that somebody waits for.
    pub fn is_another(&mut self, zone: usize, now: f64) -> Option<Vec<usize>> {
        let f = &mut self.files[zone];
        if f.others.0 > 0 && now - f.others.1 < AT_ONCE || f.others.0 >= OTHERS {
            return None;
        }
        f.others = (f.others.0 + 1, now);
        if f.others.0 < OTHERS {
            return None;
        }
        Some(f.give_up(now))
    }

    /// An answer ended as if all were well, and not all of its pieces came. If that goes on without
    /// bringing any, asking on would never end: then gives up the piece that it ended in, or the
    /// whole file if nothing else came of it either. Returns what of that somebody waits for, and
    /// whether it is the whole file. The pieces after it were never tried, so from now on it is
    /// asked for alone, and they without it.
    /// Call it before [`Line::over`]. A connection that breaks isn't meant here.
    pub fn is_short(&mut self, fetch: &Fetch, now: f64) -> (Vec<usize>, bool) {
        let f = &mut self.files[fetch.zone];
        if f.trial.is_some() {
            return (Vec::new(), false); // It is given up already.
        }
        let mut left: Vec<usize> = fetch.pieces.clone().collect();
        left.retain(|&i| f.states[i] == State::Asked && f.asked_by[i] == fetch.number);
        if left.len() < fetch.pieces.len() {
            left.iter().for_each(|&i| f.short[i] = 0);
            return (Vec::new(), false);
        }
        if now >= f.not_before {
            f.all_short += 1;
        }
        left.truncate(1);
        left.iter().for_each(|&i| f.short[i] += 1);
        if f.all_short >= ALL_SHORT {
            return (f.give_up(now), true);
        }
        left.retain(|&i| f.short[i] >= SHORT);
        (f.give_up_these(left), false)
    }

    fn wait_again(&mut self, zone: usize, piece: usize) {
        let f = &self.files[zone];
        if f.states[piece] == State::Missing {
            // What was loaded ahead may still be needed: the next `aim` knows.
            if f.wanted[piece] < f32::INFINITY {
                self.waiting.push((zone, piece));
            }
        }
    }

    /// A request is over. What didn't come of it is asked for again: at once if the request
    /// ended well, and otherwise after the pause that is returned, in seconds.
    pub fn over(&mut self, fetch: &Fetch, failed: bool, now: f64) -> f64 {
        self.running[!fetch.wanted as usize] -= 1;
        self.coming.retain(|c| c.number != fetch.number);
        self.grounds.0.retain(|n| *n != fetch.number);
        self.on_way -= fetch.bytes.end - fetch.bytes.start;
        let f = &mut self.files[fetch.zone];
        if let Some(t) = f.trial.as_mut().filter(|t| t.number == fetch.number) {
            // It didn't come, or the trial would be over.
            let wait = TRIES[(t.times + 1).min(TRIES.len() - 1)];
            (t.times, t.at, t.number) = (t.times + 1, now + wait, 0);
            // Whoever asked for it meanwhile is told, and asks anew.
            f.states[fetch.pieces.start] = State::Broken;
            f.wanted[fetch.pieces.start] = f32::INFINITY;
            return wait;
        }
        let mut pause = 0.0;
        if failed {
            // When the line breaks, all requests fail together, and that counts once.
            if now >= f.not_before {
                f.not_before = now + PAUSES[f.failed.min(PAUSES.len() - 1)];
                f.failed += 1;
            }
            pause = f.not_before - now;
        }
        for i in fetch.pieces.clone().rev() {
            // One that came damaged or had to go meanwhile may be on its way again with another.
            let f = &self.files[fetch.zone];
            if f.states[i] == State::Asked && f.asked_by[i] == fetch.number {
                self.files[fetch.zone].states[i] = State::Missing;
                self.wait_again(fetch.zone, i);
            }
        }
        pause
    }

    /// The player asks for it now, whatever failed.
    pub fn hurry(&mut self, zone: usize) {
        self.files[zone].not_before = 0.0;
    }

    /// Nothing is under way and nothing can be asked for before this time, in seconds.
    pub fn pause_until(&self) -> f64 {
        let held = self.files.iter().map(|f| f.not_before);
        held.fold(0.0, f64::max)
    }
}

/// A number that sorts as the float does, by `total_cmp`.
fn rising(v: f32) -> u32 {
    let bits = v.to_bits();
    bits ^ if v.is_sign_negative() {
        u32::MAX
    } else {
        1 << 31
    }
}

/// Cuts what comes of a request into its pieces.
pub struct Cutter {
    /// Pieces that are still to come, the next one last: number, first byte, bytes.
    left: Vec<(usize, u64, usize)>,
    /// The next byte to come.
    at: u64,
    held: Vec<u8>,
}

impl Cutter {
    pub fn new(fetch: &Fetch, all: &[Piece]) -> Cutter {
        Cutter::of(fetch.pieces.clone(), all)
    }

    /// For neighbours, from the first byte of the first one on.
    pub fn of(pieces: Range<usize>, all: &[Piece]) -> Cutter {
        let piece = |i: usize| (i, all[i].at, all[i].len as usize);
        Cutter {
            at: all.get(pieces.start).map_or(0, |p| p.at),
            left: pieces.rev().map(piece).collect(),
            held: Vec::new(),
        }
    }

    /// For all that begin at this byte of the file or behind it.
    pub fn from(at: u64, all: &[Piece]) -> Cutter {
        let first = all.partition_point(|p| p.at < at);
        Cutter {
            at,
            ..Cutter::of(first..all.len(), all)
        }
    }

    /// The start of a piece whose end hasn't come, and where in the file it is.
    pub fn begun(self) -> Option<(u64, Vec<u8>)> {
        (!self.held.is_empty()).then_some((self.at, self.held))
    }

    /// The byte of the file that it takes next.
    pub fn at(&self) -> u64 {
        self.at + self.held.len() as u64
    }

    /// The file comes from its start again. What it has given away it won't give twice.
    pub fn start_over(&mut self) {
        (self.at, self.held) = (0, Vec::new());
    }

    /// Hands every piece that is whole now to `take`, with its number.
    pub fn add(&mut self, mut bytes: &[u8], mut take: impl FnMut(usize, &[u8])) {
        while let Some(&(i, from, len)) = self.left.last() {
            // Between two pieces there may be bytes that belong to none.
            let skip = (from.saturating_sub(self.at) as usize).min(bytes.len());
            self.at += skip as u64;
            bytes = &bytes[skip..];
            let part = bytes.len().min(len - self.held.len());
            if self.at < from || part == 0 {
                return;
            }
            let (now, rest) = bytes.split_at(part);
            self.held.extend_from_slice(now);
            bytes = rest;
            if self.held.len() < len {
                return;
            }
            take(i, &self.held);
            self.held.clear();
            self.at += len as u64;
            self.left.pop();
        }
    }

    pub fn is_done(&self) -> bool {
        self.left.is_empty()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_number_rises_as_its_float_does() {
        let all = [
            f32::NEG_INFINITY,
            -7.5,
            -1e-9,
            -0.0,
            0.0,
            1e-9,
            0.3,
            48.0,
            f32::INFINITY,
        ];
        assert!(all.is_sorted_by(|a, b| rising(*a) < rising(*b)));
    }

    #[test]
    fn what_a_front_brought_along_is_taken_from_the_next_request() {
        let piece = |at, len| Piece {
            at,
            len,
            ..Piece::default()
        };
        let all = [piece(2, 1), piece(10, 5), piece(16, 6), piece(22, 4)];
        let file: Vec<u8> = (0..30).collect();
        let is_right = |i: usize, bytes: &[u8]| {
            let from = all[i].at as usize;
            assert_eq!(bytes, &file[from..from + all[i].len as usize]);
        };
        let mut had = Vec::new();
        let mut front = Cutter::from(10, &all);
        front.add(&file[10..20], |i, bytes| {
            is_right(i, bytes);
            had.push(i);
        });
        let (at, begun) = front.begun().unwrap();
        assert_eq!((at, &begun[..]), (16, &file[16..20]));
        let mut next = Cutter::of(2..4, &all);
        next.add(&begun, |_, _| panic!("none is whole yet"));
        assert_eq!(next.at(), 20);
        next.add(&file[20..26], |i, bytes| {
            is_right(i, bytes);
            had.push(i);
        });
        assert_eq!((had, next.is_done()), (vec![1, 2, 3], true));
        // Up to the end of a piece, or into the bytes between two, there is no start of one.
        for end in [15, 16] {
            let mut front = Cutter::from(10, &all);
            front.add(&file[10..end], is_right);
            assert!(front.begun().is_none());
        }
    }

    #[test]
    fn a_request_is_cut_into_its_pieces_however_it_comes() {
        let piece = |at, len| Piece {
            at,
            len,
            ..Piece::default()
        };
        let all = [piece(2, 1), piece(10, 5), piece(15, 3), piece(20, 4)];
        let file: Vec<u8> = (0..30).collect();
        let fetch = Fetch {
            zone: 0,
            number: 1,
            pieces: 1..4,
            bytes: 10..24,
            wanted: true,
            stashed: false,
            why: Why::Wanted,
        };
        for size in 1..15 {
            let mut c = Cutter::new(&fetch, &all);
            let mut got = Vec::new();
            for part in file[10..24].chunks(size) {
                assert!(!c.is_done());
                c.add(part, |i, bytes| got.push((i, bytes.to_vec())));
            }
            assert!(c.is_done());
            let right = [(1, 10..15), (2, 15..18), (3, 20..24)];
            assert_eq!(got, right.map(|(i, r)| (i, file[r].to_vec())), "{size}");
        }
    }

    const KB: u32 = 1 << 10;

    /// Pieces of 100 KB in a row, 10 m apart, each coarser than the next.
    fn file(n: usize) -> Vec<Piece> {
        let piece = |i: usize| Piece {
            at: 5_000 + i as u64 * 100 * KB as u64,
            len: 100 * KB,
            ball: [i as f32 * 10.0, 0.0, 0.0, 1.0],
            error: 0.02 / (1 << i.min(20)) as f32,
            first: i < 2,
        };
        (0..n).map(piece).collect()
    }

    #[test]
    fn a_request_gives_back_only_what_no_other_has() {
        let mut l = line_of(4);
        l.want(0, 2, 1.0);
        l.want(0, 3, 1.0);
        l.set_room(0);
        let a = l.next(0.0).unwrap();
        assert_eq!(a.pieces, 2..4);
        l.came(0, 2);
        assert!(!l.damaged(0, 2));
        l.want(0, 2, 0.0);
        let b = l.next(0.0).unwrap();
        assert_eq!(b.pieces, 2..3);
        // The first request ends, and then late words about a piece that is on its way again.
        l.came(0, 3);
        l.over(&a, false, 0.0);
        l.gone(0, 2);
        l.damaged(0, 2);
        assert!(l.is_asked(0, 2));
        assert_eq!(l.next(0.0), None, "nobody asks a second time");
        l.over(&b, false, 0.0);
        assert!(!l.is_asked(0, 2));
    }

    #[test]
    fn what_was_loaded_ahead_and_failed_comes_again_though_nobody_moves() {
        let mut l = line_of(30);
        l.aim([0.0; 3], 0.0);
        let mut now = 0.0;
        for turn in 0.. {
            let all: Vec<Fetch> = std::iter::from_fn(|| l.next(now)).collect();
            if all.is_empty() {
                break;
            }
            assert!(turn < 100);
            for (i, f) in all.iter().enumerate() {
                // Of the first requests every second one breaks off.
                if turn < 4 && i % 2 == 0 {
                    l.over(f, true, now);
                } else {
                    finish(&mut l, f);
                }
            }
            now += 10.0;
        }
        assert_eq!(l.rest().next().unwrap()[1], 0);
        assert!(l.is_whole());
    }

    #[test]
    fn one_piece_that_failed_comes_again_with_a_camera_that_stands() {
        let mut l = alike(1, true);
        l.aim([0.0; 3], 0.0);
        let first = l.next(0.0).unwrap();
        assert_eq!(l.next(0.0), None);
        l.over(&first, true, 0.0);
        assert_eq!(l.next(0.5), None, "after a pause");
        let second = l.next(1.5).expect("the same piece again");
        finish(&mut l, &second);
        assert_eq!(l.rest().next(), Some([0, 0, 48_000]));
    }

    #[test]
    fn what_goes_or_comes_damaged_is_planned_anew() {
        let mut l = alike(4, false);
        l.aim([0.0; 3], 0.0);
        while let Some(f) = l.next(0.0) {
            finish(&mut l, &f);
        }
        assert!(l.is_whole() && !l.lacks());
        l.gone(0, 1);
        assert_eq!(l.next(0.0), None, "in no line");
        assert!(l.lacks() && !l.lacks());
        l.aim([0.0; 3], 0.0);
        assert_eq!(l.next(0.0).unwrap().pieces, 1..2);
        l.damaged(0, 3);
        assert!(l.lacks());
    }

    #[test]
    fn what_comes_again_and_again_waits_longer_each_time() {
        let mut l = alike(2, false);
        let (mut now, mut waits) = (100.0, Vec::new());
        for _ in 0..9 {
            l.want(0, 0, 0.0);
            let from = now;
            let f = loop {
                if let Some(f) = l.next(now) {
                    break f;
                }
                assert!(l.holds_back(), "somebody has to look again");
                now += 0.5;
            };
            waits.push(now - from);
            finish(&mut l, &f);
            l.gone(0, 0);
        }
        assert_eq!(waits, [0.0, 0.0, 1.0, 2.0, 4.0, 8.0, 16.0, 32.0, 32.0]);
        // The others don't wait for it, and don't take it along.
        l.want(0, 0, 0.0);
        l.want(0, 1, 5.0);
        let f = l.next(now).unwrap();
        assert_eq!(f.pieces, 1..2);
        finish(&mut l, &f);
        // Much later it is as good as new.
        now += 1_000.0;
        let f = l.next(now).unwrap();
        finish(&mut l, &f);
        l.gone(0, 0);
        l.want(0, 0, 0.0);
        assert!(l.next(now).is_some() && !l.holds_back());
    }

    #[test]
    fn what_the_second_store_has_needs_no_line_and_never_waits() {
        let mut l = alike(4, false);
        for i in 1..3 {
            l.stashed(0, i, true);
        }
        (0..4).for_each(|i| l.want(0, i, i as f32));
        let all: Vec<Fetch> = std::iter::from_fn(|| l.next(1.0)).collect();
        let what: Vec<_> = all.iter().map(|f| (f.pieces.clone(), f.stashed)).collect();
        assert_eq!(what, [(0..1, false), (1..3, true), (3..4, false)]);
        all.iter().for_each(|f| finish(&mut l, f));
        // However often it goes from memory, it is read again at once.
        for _ in 0..9 {
            l.gone(0, 1);
            l.want(0, 1, 0.0);
            let f = l.next(1.0).unwrap();
            assert!(f.stashed && f.pieces == (1..2) && !l.holds_back());
            finish(&mut l, &f);
        }
        // Once it is lost there, the line brings it at once, though it was read so often.
        l.gone(0, 1);
        l.stashed(0, 1, false);
        l.want(0, 1, 0.0);
        let f = l.next(1.0).unwrap();
        assert!(!f.stashed && f.pieces == (1..2) && !l.holds_back());
        // While the line is broken, the store is still read.
        l.gone(0, 2);
        l.over(&f, true, 1.0);
        l.want(0, 2, 0.0);
        let f = l.next(1.0).unwrap();
        assert!(f.stashed && f.pieces == (2..3));
        finish(&mut l, &f);
        // One that comes damaged is asked for over the line, also if it is written only after that.
        l.damaged(0, 2);
        l.stashed(0, 2, true);
        l.want(0, 2, 0.0);
        assert!(!l.next(100.0).unwrap().stashed);
    }

    #[test]
    fn what_is_under_way_when_the_camera_moves_and_then_fails_comes_again() {
        let mut l = alike(1, true);
        l.aim([0.0; 3], 0.0);
        let f = l.next(0.0).unwrap();
        l.aim([500.0, 0.0, 0.0], 0.0);
        l.over(&f, true, 0.0);
        assert!(l.next(1.5).is_some());
    }

    #[test]
    fn of_a_file_that_was_given_up_nothing_is_asked_for_again() {
        let mut l = alike(4, false);
        l.want(0, 0, 0.0);
        let f = l.next(0.0).unwrap();
        finish(&mut l, &f);
        l.want(0, 1, 0.0);
        let f = l.next(0.0).unwrap();
        finish(&mut l, &f);
        l.is_another(0, 10.0);
        assert!(l.is_another(0, 20.0).is_some());
        // It was here, and now it can't come any more.
        l.gone(0, 0);
        assert!(l.is_broken(0, 0));
        assert!(l.damaged(0, 1), "given up at once");
        l.want(0, 0, 0.0);
        l.aim([0.0; 3], 0.0);
        assert_eq!(l.next(30.0), None);
        assert_eq!(l.rest().next().unwrap()[1], 0);
    }

    /// Whatever goes wrong in whatever order: once the line is good again everything comes by itself,
    /// though nobody moves or asks.
    #[test]
    fn nothing_is_ever_forgotten() {
        for seed in 0..3_000u64 {
            let mut dice = seed * 7_919 + 1;
            let mut roll = move |n: u64| {
                dice ^= dice << 13;
                dice ^= dice >> 7;
                dice ^= dice << 17;
                dice % n
            };
            let mut l = Line::new(2);
            for z in 0..2 {
                let far = z as f32 * 300.0;
                l.add(z, file(8), &[], vec![[far, 0.0, 0.0]]);
            }
            l.set_room(1 << 30);
            l.aim([0.0; 3], 0.0);
            let (mut now, mut under_way) = (0.0, Vec::new());
            let turns = 5 + roll(60);
            for _ in 0..turns {
                now += roll(3) as f64;
                let (z, i) = (roll(2) as usize, roll(8) as usize);
                match roll(9) {
                    0 => l.aim([roll(900) as f32, 0.0, 0.0], 100.0),
                    1 => l.gone(z, i),
                    2 => _ = l.damaged(z, i),
                    3 => l.want(z, i, roll(5) as f32),
                    4 if roll(20) == 0 => _ = l.is_another(z, now),
                    5 | 6 if !under_way.is_empty() => {
                        let f: Fetch = under_way.swap_remove(roll(under_way.len() as u64) as usize);
                        let some = f.pieces.clone().take(roll(4) as usize);
                        some.for_each(|i| _ = l.came(f.zone, i));
                        l.over(&f, roll(2) == 0, now);
                    }
                    _ => under_way.extend(l.next(now)),
                }
            }
            for f in under_way {
                l.over(&f, true, now);
            }
            let mut asked = 0;
            for _ in 0..20 {
                now += 20.0;
                if l.lacks() {
                    l.aim([0.0; 3], 0.0);
                }
                while let Some(f) = l.next(now).filter(|_| asked < 50) {
                    asked += 1;
                    finish(&mut l, &f);
                }
            }
            let left: u64 = l.rest().map(|r| r[1]).sum();
            assert_eq!(left, 0, "seed {seed}");
            assert!(asked <= 16, "seed {seed} asked {asked} times");
        }
    }

    #[test]
    fn an_older_request_leaves_the_newer_one_its_piece() {
        let mut l = alike(2, false);
        l.want(0, 0, 0.0);
        l.want(0, 1, 0.0);
        let a = l.next(0.0).unwrap();
        assert_eq!(a.pieces, 0..2);
        l.came(0, 0);
        l.damaged(0, 0);
        l.want(0, 0, 0.0);
        let b = l.next(0.0).unwrap();
        assert_eq!(b.pieces, 0..1);
        l.came(0, 1);
        l.over(&a, false, 0.0);
        assert!(l.is_asked(0, 0));
        assert_eq!(l.next(0.0), None);
    }

    #[test]
    fn past_the_first_limit_neighbours_dont_come_twice() {
        let mut l = alike(3, false);
        l.aim([0.0; 3], 0.0);
        let all = l.next(0.0).unwrap();
        assert_eq!(all.pieces, 0..3);
        l.came(0, 1);
        l.over(&all, true, 0.0);
        l.gone(0, 1);
        l.set_limit(Limit::Careful);
        l.aim([0.0; 3], 0.0);
        let (a, b) = (l.next(9.0).unwrap(), l.next(9.0).unwrap());
        let mut both = [a.pieces, b.pieces];
        both.sort_by_key(|p| p.start);
        assert_eq!(both, [0..1, 2..3]);
        // Unless somebody waits for it.
        l.want(0, 1, 0.0);
        assert_eq!(l.next(9.0).unwrap().why, Why::WantedAgain);
    }

    #[test]
    fn nothing_is_asked_for_that_would_go_past_the_limit() {
        let mut l = line_of(40);
        l.aim([0.0; 3], 0.0);
        l.want(0, 39, 0.0);
        l.set_left(700_000);
        let mut under_way = Vec::new();
        while let Some(f) = l.next(0.0) {
            under_way.push(f);
        }
        let sum: u64 = under_way.iter().map(|f| f.bytes.end - f.bytes.start).sum();
        assert!(sum > 0 && sum <= 700_000, "{sum}");
        assert!(!l.is_full(), "some is still to come");
        for f in under_way {
            finish(&mut l, &f);
        }
        let mut all = sum;
        l.set_left(700_000 - all);
        while let Some(f) = l.next(0.0) {
            all += f.bytes.end - f.bytes.start;
            finish(&mut l, &f);
            l.set_left(700_000 - all);
        }
        assert!(all > 500_000 && l.is_full(), "{all}");
        l.set_left(1 << 30);
        assert!(l.next(0.0).is_some() && !l.is_full());
    }

    #[test]
    fn a_line_that_breaks_counts_once_and_the_player_can_hurry_it() {
        let mut l = line_of(40);
        for i in 0..40 {
            l.want(0, i, i as f32);
        }
        let all: Vec<Fetch> = std::iter::from_fn(|| l.next(0.0)).collect();
        assert!(all.len() > 1);
        for f in &all {
            assert_eq!(l.over(f, true, 0.0), 1.0);
        }
        assert_eq!(l.next(0.5), None);
        l.hurry(0);
        assert!(l.next(0.5).is_some());
    }

    #[test]
    fn a_file_that_is_another_one_now_is_given_up() {
        let mut l = line_of(6);
        l.aim([0.0; 3], 0.0);
        l.want(0, 5, 1.0);
        let (a, b) = (l.next(0.0).unwrap(), l.next(0.0).unwrap());
        l.came(0, 0);
        assert_eq!(l.is_another(0, 1.0), None);
        assert_eq!(l.is_another(0, 1.1), None, "the same moment");
        l.over(&a, true, 1.1);
        assert_eq!(l.is_another(0, 3.0), Some(vec![5]));
        l.over(&b, true, 3.0);
        assert_eq!(l.is_another(0, 9.0), None, "told once");
        l.want(0, 3, 0.0);
        l.aim([50.0, 0.0, 0.0], 0.0);
        assert_eq!(l.next(32.9), None);
        assert!(l.is_here(0, 0) && l.is_broken(0, 3));
        assert_eq!(l.rest().next().unwrap()[1], 0);
    }

    /// Gives up a file of 30 pieces of which the first one is here, at 100 s.
    fn given_up() -> Line {
        let mut l = line_of(30);
        l.aim([0.0; 3], 0.0);
        l.came(0, 0);
        l.want(0, 5, 1.0);
        l.is_another(0, 90.0);
        assert_eq!(l.is_another(0, 100.0), Some(vec![5]));
        l
    }

    #[test]
    fn a_file_that_was_given_up_is_tried_again_ever_more_seldom() {
        let mut l = given_up();
        let (mut now, mut asked, mut bytes) = (100.0, Vec::new(), 0);
        while now < 100.0 + 3_600.0 {
            l.want(0, 5, 1.0);
            while let Some(f) = l.next(now) {
                assert_eq!(f.pieces, 1..2, "one piece, of the coarse look");
                assert_eq!(l.next(now), None, "one request at a time");
                asked.push(now - 100.0);
                bytes += f.bytes.end - f.bytes.start;
                assert_eq!(l.is_another(0, now), None, "said once");
                l.over(&f, false, now);
                assert!(l.is_broken(0, 1) && l.is_broken(0, 5));
            }
            assert_eq!(l.rest().next().unwrap()[1], 0, "nobody waits for it");
            now += 3.0;
        }
        assert_eq!(asked[..5], [30.0, 90.0, 210.0, 510.0, 810.0]);
        assert_eq!(asked.len(), 14);
        assert_eq!(bytes, 14 * 100 * KB as u64);
        assert_eq!((l.running, l.on_way), ([0, 0], 0));
    }

    #[test]
    fn a_file_that_comes_back_loads_whole_and_once() {
        let mut l = given_up();
        assert_eq!(l.next(120.0), None);
        // Trials that end short or break count like any other, and are no news.
        for (now, failed) in [(130.0, false), (190.0, true)] {
            let f = l.next(now).unwrap();
            if !failed {
                assert_eq!(l.is_short(&f, now), (Vec::new(), false));
            }
            l.over(&f, failed, now);
        }
        assert!(!l.may_try(309.0) && l.may_try(310.0));
        let f = l.next(310.0).unwrap();
        finish(&mut l, &f);
        assert!(l.is_here(0, 1) && !l.is_broken(0, 5));
        assert!(l.lacks(), "it has to be planned anew");
        l.aim([0.0; 3], 0.0);
        let mut came = vec![1, 0];
        while let Some(f) = l.next(311.0) {
            came.extend(f.pieces.clone());
            finish(&mut l, &f);
        }
        came.sort_unstable();
        assert_eq!(came, (0..30).collect::<Vec<_>>());
        // If it goes once more, all of it starts anew, with the first pause.
        l.gone(0, 7);
        l.is_another(0, 400.0);
        assert!(l.is_another(0, 401.0).is_some());
        assert!(!l.may_try(430.0) && l.may_try(431.0));
    }

    #[test]
    fn who_asks_for_the_piece_of_a_trial_does_not_wait_when_it_fails() {
        let mut l = given_up();
        let f = l.next(130.0).unwrap();
        l.want(0, 1, 1.0);
        assert!(l.rest().next().unwrap()[1] > 0, "it may come");
        l.over(&f, false, 130.0);
        assert!(l.is_broken(0, 1));
        assert_eq!(l.rest().next().unwrap()[1], 0, "nobody waits for it");
        // Wanted again after the file is back, it comes before the rest.
        let f = l.next(190.0).unwrap();
        finish(&mut l, &f);
        l.want(0, 5, 1.0);
        assert!(l.next(190.0).unwrap().pieces.contains(&5));
    }

    #[test]
    fn a_front_goes_after_its_zone_and_the_zone_left_longest_ago_goes_first() {
        let mut l = Line::new(3);
        for zone in 0..3 {
            l.add(zone, file(4), &[], vec![[zone as f32 * 50_000.0, 0.0, 0.0]]);
        }
        // For the coarse look of one zone.
        l.set_room(200 * KB as u64);
        l.aim([0.0; 3], 0.0);
        l.used(1, 2, 100.0);
        l.used(2, 3, 400.0);
        let now = 500.0;
        let open = [0, 1, 2].map(|z| l.worth_open(z, now));
        assert!(open[0] > 1.0, "it is needed here: {open:?}");
        assert!(open[1] < open[2] && open[2] < 1.0, "{open:?}");
        for (zone, open) in open.iter().enumerate() {
            assert!((0..4).all(|i| l.worth(zone, i, now) < *open));
        }
    }

    #[test]
    fn online_again_means_at_once_but_never_past_the_limit() {
        let mut l = given_up();
        for now in [130.0, 190.0, 310.0] {
            let f = l.next(now).unwrap();
            l.over(&f, false, now);
        }
        assert_eq!(l.next(400.0), None);
        l.try_now();
        l.set_limit(Limit::Stop);
        assert!(!l.may_try(400.0));
        assert_eq!(l.next(400.0), None);
        l.set_limit(Limit::Careful);
        l.set_left(10);
        assert_eq!(l.next(400.0), None, "it wouldn't fit");
        assert!(!l.is_full(), "and that is no reason to stop the visit");
        l.set_left(u64::MAX);
        let f = l.next(400.0).unwrap();
        // The browser says it again while that is under way.
        l.try_now();
        assert_eq!(l.next(400.0), None);
        l.over(&f, false, 400.0);
        assert!(!l.may_try(459.0) && l.may_try(460.0));
    }

    #[test]
    fn a_file_whose_answers_end_well_and_bring_nothing_is_given_up() {
        let mut l = line_of(400);
        l.aim([0.0; 3], 0.0);
        l.want(0, 399, 0.0);
        let (mut lost, mut given_up) = (Vec::new(), 0);
        for turn in 0..ALL_SHORT {
            let now = turn as f64 * 20.0;
            // All requests end together, and that counts once.
            let all: Vec<Fetch> = std::iter::from_fn(|| l.next(now)).collect();
            assert!(all.len() > 1 && given_up == 0, "turn {turn}");
            for f in &all {
                let (awaited, whole) = l.is_short(f, now);
                lost.extend(awaited);
                given_up += whole as u8;
                l.over(f, true, now);
            }
            // What somebody waits for is said to be lost as soon as it is.
            assert_eq!(lost.len(), (turn >= SHORT - 1) as usize);
        }
        assert_eq!((lost, given_up), (vec![399], 1), "told once");
        l.aim([0.0; 3], 0.0);
        assert_eq!(l.next(209.0), None);
        assert_eq!(l.rest().next().unwrap()[1], 0);
    }

    #[test]
    fn one_piece_that_never_comes_whole_is_given_up_alone() {
        let mut l = line_of(4);
        l.aim([0.0; 3], 0.0);
        let (mut now, mut asked) = (0.0, [0; 4]);
        while let Some(f) = l.next(now) {
            f.pieces.clone().for_each(|i| asked[i] += 1);
            assert!(asked[1] <= 1 + SHORT, "{asked:?}");
            // The answer always ends within piece 1.
            f.pieces.clone().take_while(|&i| i != 1).for_each(|i| {
                l.came(0, i);
            });
            let short = f.pieces.contains(&1);
            assert!(!short || !l.is_short(&f, now).1);
            l.over(&f, short, now);
            now += 20.0;
        }
        assert!(l.is_broken(0, 1));
        assert!([0, 2, 3].iter().all(|&i| l.is_here(0, i)), "{asked:?}");
        assert_eq!(l.rest().next().unwrap()[1], 0);
    }

    #[test]
    fn the_neighbours_of_a_piece_that_never_comes_whole_come_without_it() {
        for bad in 0..3 {
            let mut l = alike(3, true);
            l.aim([0.0; 3], 0.0);
            (0..3).for_each(|i| l.want(0, i, 0.0));
            let mut lost = Vec::new();
            for turn in 0..20 {
                let now = turn as f64 * 20.0;
                for f in std::iter::from_fn(|| l.next(now)).collect::<Vec<_>>() {
                    // The first answer may still bring the pieces before it.
                    assert!(turn < 2 || f.pieces.len() == 1 || !f.pieces.contains(&bad));
                    for i in f.pieces.clone().take_while(|&i| i != bad) {
                        l.came(0, i);
                    }
                    let short = f.pieces.contains(&bad);
                    if short {
                        let (awaited, whole) = l.is_short(&f, now);
                        assert!(!whole);
                        lost.extend(awaited);
                    }
                    l.over(&f, short, now);
                }
            }
            assert_eq!(lost, [bad]);
            assert!((0..3).all(|i| l.is_here(0, i) != (i == bad)), "{bad}");
        }
    }

    #[test]
    fn a_connection_that_breaks_is_never_given_up_and_progress_counts_anew() {
        let mut l = alike(2, false);
        l.aim([0.0; 3], 0.0);
        let mut now = 0.0;
        let mut ask = |l: &mut Line, short: bool, comes: usize| {
            now += 20.0;
            let f = l.next(now).expect("asked for again");
            f.pieces.clone().take(comes).for_each(|i| {
                l.came(0, i);
            });
            assert!(!short || l.is_short(&f, now) == (vec![], false));
            l.over(&f, true, now);
        };
        (0..50).for_each(|_| ask(&mut l, false, 0));
        (1..SHORT).for_each(|_| ask(&mut l, true, 0));
        ask(&mut l, true, 1);
        (1..SHORT).for_each(|_| ask(&mut l, true, 0));
        ask(&mut l, false, 1);
        assert!(l.is_whole() && l.is_here(0, 0) && l.is_here(0, 1));
    }

    #[test]
    fn past_the_limit_nothing_comes_twice_by_itself_and_then_nothing_at_all() {
        let mut l = line_of(4);
        l.aim([0.0; 3], 0.0);
        let first = l.next(0.0).unwrap();
        assert_eq!((first.pieces.clone(), first.why), (0..2, Why::Ahead));
        l.came(0, 0);
        l.came(0, 1);
        l.over(&first, false, 0.0);
        l.gone(0, 0);
        l.set_limit(Limit::Careful);
        l.aim([50.0, 0.0, 0.0], 0.0);
        let size = 100 * KB as u64;
        assert_eq!(l.rest().next(), Some([0, 2 * size, 4 * size]));
        let next = l.next(0.0).unwrap();
        assert_eq!(
            (next.pieces, next.why),
            (2..4, Why::Ahead),
            "what never came"
        );
        assert_eq!(l.next(0.0), None, "but nothing twice");
        l.want(0, 0, 1.0);
        assert!(l.next(0.0).is_some_and(|f| f.why == Why::WantedAgain));
        l.gone(0, 1);
        l.want(0, 1, 1.0);
        l.set_limit(Limit::Stop);
        assert_eq!(l.next(0.0), None);
        l.set_limit(Limit::Careful);
        assert!(l.next(0.0).is_some_and(|f| f.pieces == (1..2)));
    }

    fn line_of(n: usize) -> Line {
        let mut l = Line::new(1);
        l.add(0, file(n), &[], vec![[0.0; 3]]);
        l.set_room(u64::MAX);
        l
    }

    #[test]
    fn the_loading_screen_hears_of_everything_that_comes() {
        let mut l = Line::new(2);
        l.add(0, file(4), &[true], vec![[0.0; 3]]);
        l.add(1, file(4), &[], vec![[CELL_METRES * 4.0, 0.0, 0.0]]);
        l.set_room(1 << 30);
        l.aim([0.0; 3], 0.0);
        let size = 100 * KB as u64;
        let says = |l: &Line| l.visit().map(|z| z.map(|b| b / size)).collect::<Vec<_>>();
        assert_eq!(says(&l), [[4, 3, 1, 4], [2, 2, 0, 4]], "all of the near one, the coarse look of the other");
        l.want(1, 3, 1.0);
        assert_eq!(says(&l)[1], [3, 3, 0, 4], "and what the picture asks for");
        l.came(1, 3);
        l.used(1, 3, 1.0);
        assert_eq!(says(&l)[1], [3, 2, 1, 4], "it still counts once it is here");
    }

    /// Neighbours of 48 KB that are all needed as soon.
    fn alike(n: u64, first: bool) -> Line {
        let piece = |i| Piece {
            at: 100 + i * 48_000,
            len: 48_000,
            ball: [0.0, 0.0, 0.0, 10.0],
            error: 1.0,
            first,
        };
        let mut l = Line::new(1);
        l.add(0, (0..n).map(piece).collect(), &[], vec![[0.0; 3]]);
        l.set_room(1 << 30);
        l
    }

    fn finish(l: &mut Line, f: &Fetch) {
        f.pieces.clone().for_each(|i| _ = l.came(f.zone, i));
        l.over(f, false, 0.0);
    }

    #[test]
    fn zones_that_the_first_picture_shows_get_most_of_the_line() {
        let mut l = alike(400, false);
        l.set_room(0);
        l.sharpens(true);
        l.is_like(1e8, 0.1); // so that nothing under way is ever enough
        // Every other one, and too far apart to come along.
        (0..400).step_by(8).for_each(|i| l.want(0, i, 1.0));
        l.fronts_first(true);
        let few = std::iter::from_fn(|| l.next(0.0)).count();
        l.fronts_first(false);
        let more = std::iter::from_fn(|| l.next(0.0)).count();
        assert_eq!([few, few + more], [BESIDE_FRONTS, REQUESTS[0]]);
    }

    #[test]
    fn coarse_looks_come_first_and_everything_comes_once() {
        let mut l = line_of(40);
        l.aim([0.0; 3], 100.0);
        let first = l.next(0.0).unwrap();
        assert_eq!((first.pieces.clone(), first.wanted), (0..2, false));
        assert_eq!(first.bytes, 5_000..5_000 + 200 * KB as u64);
        finish(&mut l, &first);
        let mut seen = vec![0; 40];
        seen[..2].fill(1);
        while let Some(f) = l.next(0.0) {
            f.pieces.clone().for_each(|i| seen[i] += 1);
            assert!(f.bytes.end - f.bytes.start <= LEAST);
            finish(&mut l, &f);
        }
        assert_eq!(seen, [1; 40]);
        assert_eq!(l.missing(false), 0);
    }

    #[test]
    fn what_one_has_to_see_to_fly_comes_before_the_coarse_looks() {
        let mut l = line_of(140);
        l.aim([0.0; 3], 100.0);
        l.want(0, 30, 1.01 * HURRIES);
        l.want(0, 60, 0.99 * HURRIES);
        let a = l.next(0.0).unwrap();
        assert!(a.wanted && a.pieces.contains(&30));
        assert_eq!(l.next(0.0).unwrap().pieces, 0..2, "the coarse look");
        assert!(l.next(0.0).unwrap().pieces.contains(&60));
    }

    #[test]
    fn after_a_pause_the_ground_comes_before_all_that_one_sees() {
        let mut l = line_of(140);
        l.aim([0.0; 3], 100.0);
        l.sharpens(true);
        l.pause(true);
        // Asked for one after the other while the server refuses, the ground last of all.
        (20..60).for_each(|i| l.want(0, i, 5.0 * HURRIES));
        (60..90).for_each(|i| l.want(0, i, i as f32));
        l.want(0, 120, GROUND);
        l.want(0, 130, GROUND);
        assert_eq!(l.next(0.0), None);
        l.pause(false);
        let first = [0; 2].map(|_| l.next(0.0).unwrap());
        assert_eq!(first.clone().map(|f| f.pieces), [120..121, 130..131]);
        // It has the line to itself, unless its answers hang.
        assert_eq!(l.next(0.0), None);
        finish(&mut l, &first[0]);
        assert_eq!(l.next(ALONE - 0.1), None);
        assert!(l.next(ALONE).unwrap().pieces.contains(&20));
    }

    #[test]
    fn the_sky_after_a_jump_comes_after_the_ground_and_before_every_shape() {
        let mut l = line_of(140);
        l.aim([0.0; 3], 100.0);
        // Asked for last of all, as the rank that the page makes of the streamer's pixels.
        l.want(0, 30, 5.0 * HURRIES);
        l.want(0, 60, -50_000.0);
        l.want(0, 90, -stream::brain::SKY_HERE_PX);
        l.want(0, 120, GROUND_SOON);
        let order: Vec<_> = (0..4).map(|_| l.next(0.0).unwrap().pieces).collect();
        let place = |i| order.iter().position(|p| p.contains(&i)).expect("asked for");
        assert!(place(120) < place(90) && place(90) < place(60) && place(60) < place(30), "{order:?}");
    }

    #[test]
    fn ground_comes_by_itself_and_however_much_is_under_way() {
        let mut l = alike(4000, false);
        l.set_room(0);
        l.sharpens(true);
        l.is_like(1e8, 0.1); // so that nothing under way is ever enough
        l.fronts_first(true);
        (0..4000).step_by(8).for_each(|i| l.want(0, i, 1.0));
        assert_eq!(std::iter::from_fn(|| l.next(0.0)).count(), BESIDE_FRONTS);
        l.fronts_first(false);
        assert!(std::iter::from_fn(|| l.next(0.0)).count() > 1);
        // What lies beside it and is wanted for the picture stays out, and more ground comes along.
        (3001..3006).for_each(|i| l.want(0, i, 1.0));
        l.want(0, 3003, GROUND_SOON);
        l.want(0, 3002, GROUND_SOON);
        assert_eq!(l.next(0.0).unwrap().pieces, 3002..3004);
        assert_eq!(l.next(0.0), None);
    }

    #[test]
    fn what_is_wanted_jumps_the_queue_and_the_rest_fills_the_line() {
        let mut l = line_of(140);
        l.set_gap(0);
        l.sharpens(true);
        l.is_like(1e8, 0.1); // so that nothing under way is ever enough
        l.aim([0.0; 3], 100.0);
        let ahead = l.next(0.0).unwrap();
        assert!(!ahead.wanted);
        l.want(0, 30, 2.0);
        l.want(0, 20, 1.0);
        let a = l.next(0.0).unwrap();
        assert!(a.wanted && a.pieces.contains(&20), "the soonest first");
        let b = l.next(0.0).unwrap();
        assert!(b.wanted && b.pieces.contains(&30));
        (32..REQUESTS[0] + 32).for_each(|i| l.want(0, 2 * i, 3.0));
        assert!((2..REQUESTS[0]).all(|_| l.next(0.0).unwrap().wanted));
        // A wanted piece waits for a free request. The line has room, so what comes in any case fills it.
        let rest: Vec<Fetch> = std::iter::from_fn(|| l.next(0.0)).collect();
        assert!(!rest.is_empty() && rest.iter().all(|f| !f.wanted));
        assert!(rest.len() < MORE_AHEAD);
        // The next one that gets free is for what is wanted.
        finish(&mut l, &b);
        assert!(l.next(0.0).unwrap().wanted);
    }

    #[test]
    fn gently_little_goes_ahead_and_nothing_beside_what_is_wanted() {
        let mut l = alike(4_000, false);
        l.gently(true);
        l.is_like(1e8, 0.3);
        l.aim([0.0; 3], 100.0);
        l.set_gap(0);
        let all = |l: &mut Line| -> Vec<Fetch> { std::iter::from_fn(|| l.next(0.0)).collect() };
        let ahead = all(&mut l);
        assert_eq!(ahead.len(), REQUESTS[1]);
        let is_small = |f: &Fetch| !f.wanted && f.bytes.end - f.bytes.start <= GENTLY.1;
        assert!(ahead.iter().all(is_small));
        ahead.iter().for_each(|f| finish(&mut l, f));
        (0..100).for_each(|i| l.want(0, 2_000 + 10 * i, 1.0));
        let wanted = all(&mut l);
        assert!(wanted.len() == GENTLY.0 && wanted.iter().all(|f| f.wanted));
    }

    #[test]
    fn no_more_is_on_its_way_than_may_lie_in_memory() {
        let most = 8 << 20;
        let take = |limit: u64| {
            let mut l = alike(4_000, false);
            l.holds_at_most(limit);
            l.is_like(1e8, 0.3);
            l.aim([0.0; 3], 100.0);
            l.set_gap(0);
            let (mut open, mut highest, mut pieces) = (std::collections::VecDeque::<Fetch>::new(), 0, 0);
            loop {
                open.extend(std::iter::from_fn(|| l.next(0.0)));
                highest = highest.max(open.iter().map(|f| f.bytes.end - f.bytes.start).sum::<u64>());
                let Some(f) = open.pop_front() else { break };
                pieces += f.pieces.len();
                finish(&mut l, &f);
            }
            (highest, pieces)
        };
        let (free, all) = take(0);
        let (held, same) = take(most);
        assert!(free > most, "without the limit {free} bytes");
        // The last request may end a piece later.
        assert!(held <= most + LEAST, "{held} bytes at once");
        assert_eq!(all, same, "and everything still comes");
    }

    #[test]
    fn small_wanted_pieces_never_leave_the_line_empty_and_large_ones_have_it_alone() {
        // 6 MB/s, sharp, and a hundred small pieces that lead to more: sixteen at once, that is 0.8 MB.
        let mut l = alike(4_000, false);
        l.is_like(6e6, 0.3);
        l.aim([0.0; 3], 100.0);
        (0..100).for_each(|i| l.want(0, 40 * i, 1.0));
        l.set_gap(0);
        let all: Vec<Fetch> = std::iter::from_fn(|| l.next(0.0)).collect();
        let bytes = |wanted: bool| {
            let of = all.iter().filter(|f| f.wanted == wanted);
            of.map(|f| f.bytes.end - f.bytes.start).sum::<u64>()
        };
        assert!(all[..UNSEEN].iter().all(|f| f.wanted), "they go first");
        assert!(bytes(true) < 1_000_000);
        let sum = bytes(true) + bytes(false);
        assert!(sum >= 1_800_000, "what comes before an answer");
        assert!(sum < 3_000_000, "or it would hold up the small ones");
        // On a slow line these are more than a second of it, and nothing goes beside them.
        let mut slow = alike(4_000, false);
        slow.is_like(3e5, 0.3);
        slow.aim([0.0; 3], 100.0);
        slow.set_gap(0);
        (0..100).for_each(|i| slow.want(0, 40 * i, -1.0));
        let all: Vec<Fetch> = std::iter::from_fn(|| slow.next(0.0)).collect();
        assert!(all.iter().all(|f| f.wanted));
        assert_eq!(all.len(), REQUESTS[0]);
    }

    #[test]
    fn what_the_picture_wants_of_a_zone_far_off_is_counted_apart_until_it_is_here() {
        let mut l = Line::new(2);
        l.set_room(u64::MAX);
        l.add(0, file(4), &[true; 4], vec![[0.0; 3]]);
        l.add(1, file(4), &[true, false, false, false], vec![[9.0 * CELL_METRES, 0.0, 0.0]]);
        l.aim([0.0; 3], 0.0);
        let len = |l: &Line, i: usize| l.pieces(1)[i].len as u64;
        assert_eq!(l.wanted_far(), 0, "what nobody wants doesn't have to come");
        (0..3).for_each(|i| l.want(1, i, 1.0));
        assert_eq!(l.wanted_far(), len(&l, 1) + len(&l, 2), "the first one is here");
        assert_eq!(l.rest().map(|r| r[1]).sum::<u64>(), 0, "round the player nothing is missing");
        let fetch = l.next(0.0).expect("a request");
        assert!(l.wanted_far() > 0, "it is only on its way: {:?}", fetch.pieces);
        l.want(0, 1, 1.0);
        l.aim([9.0 * CELL_METRES, 0.0, 0.0], 0.0);
        assert_eq!(l.wanted_far(), 0, "now `rest` counts it");
    }

    #[test]
    fn the_first_view_gets_the_line_and_what_lies_ahead_comes_when_nothing_else_does() {
        let line = |wanted: usize| {
            let mut l = line_of(200);
            l.sharpens(true);
            l.is_like(6e6, 0.1);
            l.aim([0.0; 3], 100.0);
            let first = l.next(0.0).unwrap();
            finish(&mut l, &first);
            (0..wanted).for_each(|i| l.want(0, 20 + 5 * i, 1.0));
            l.view_first(30.0);
            l
        };
        let kinds = |l: &mut Line, now: f64| {
            let all: Vec<_> = std::iter::from_fn(|| l.next(now))
                .map(|f| f.wanted)
                .collect();
            let wanted = all.iter().filter(|&&w| w).count();
            assert!(all[..wanted].iter().all(|&w| w), "what is wanted goes first: {all:?}");
            (wanted, all.len() - wanted)
        };
        // 0.6 MB comes before an answer begins. Twice that is under way, and a request ahead brings just under 0.6.
        assert_eq!(kinds(&mut line(14), 1.0), (14, 0), "all of the line");
        assert_eq!(kinds(&mut line(4), 1.0), (4, 2), "they leave it empty");
        assert_eq!(kinds(&mut line(0), 1.0), (0, 3), "nobody asks");
        let mut l = line(4);
        l.sharpens(false);
        assert!(kinds(&mut l, 30.0).1 > 0, "never for longer");
        // One can fly, and it isn't sharp yet: the small pieces fill the line, or large ones do where they don't.
        let early = |wanted: usize| {
            let mut l = line(wanted);
            l.view_first(0.0);
            kinds(&mut l, 1.0)
        };
        assert_eq!((early(14), early(4).0), ((14, 0), 4));
        assert!(early(4).1 > 0);
        let mut l = line(14);
        l.view_first(0.0);
        l.sharpens(false);
        let all: Vec<Fetch> = std::iter::from_fn(|| l.next(1.0)).collect();
        assert_eq!(all.iter().filter(|f| f.wanted).count(), 14);
        // Once nobody waits for anything, large requests have the line.
        l.waiting.clear();
        all.iter().for_each(|f| finish(&mut l, f));
        let mut under_way = |now: f64| {
            while l.next(now).is_some_and(|f| !f.wanted) {}
            (l.under_way(false), l.fills())
        };
        let (at_once, fills) = under_way(1.0);
        assert!(at_once < 2 * fills, "more may be wanted in a moment");
        assert!(under_way(1.0 + 2.0 * QUIET).0 > 2 * fills);
    }

    #[test]
    fn neighbours_share_a_request_across_a_small_gap_only() {
        let sizes = [100, 6, 100, 20, 20];
        let mut at = 0;
        let pieces = sizes.map(|kb| {
            let p = Piece {
                at,
                len: kb * KB,
                ..Piece::default()
            };
            at += p.len as u64;
            p
        });
        let asked = |room: u64, gap: Option<u64>, rank: f32| {
            let mut l = Line::new(1);
            l.set_room(room);
            l.sharpens(rank < 0.0);
            gap.into_iter().for_each(|gap| l.set_gap(gap));
            l.add(0, pieces.to_vec(), &[], vec![[0.0; 3]]);
            for i in [0, 2, 4] {
                l.want(0, i, rank);
            }
            let all = std::iter::from_fn(|| l.next(0.0)).map(|f| f.pieces);
            all.collect::<Vec<_>>()
        };
        let one: Vec<_> = std::iter::once(0..5).collect();
        for room in [u64::MAX, 0] {
            assert_eq!(asked(room, None, -5.0), [0..3, 4..5], "6 KB, then 20");
            assert_eq!(asked(room, None, 5.0), one, "later both are small");
        }
        for rank in [-5.0, 5.0] {
            let none = asked(u64::MAX, Some(0), rank);
            assert_eq!(none, [0..1, 2..3, 4..5], "a test");
        }
    }

    /// 100 pieces of 20 KB, of which some are wanted. The first one is at `near` metres of the camera, and all
    /// have the same error.
    fn scattered(near: f32, wanted: impl Fn(usize) -> bool) -> Line {
        let piece = |i: usize| Piece {
            at: 100 + i as u64 * 20 * KB as u64,
            len: 20 * KB,
            ball: [near, 0.0, 0.0, 1.0],
            error: 0.1,
            first: false,
        };
        let mut l = Line::new(1);
        l.add(0, (0..100).map(piece).collect(), &[], vec![[0.0; 3]]);
        l.set_room(1 << 30);
        l.aim([0.0; 3], 100.0);
        (0..100)
            .filter(|&i| wanted(i))
            .for_each(|i| l.want(0, i, i as f32));
        l
    }

    /// Pieces of 20 KB as in `scattered`, on a line of 200 Mbit/s, where one can fly and neighbours ride along.
    fn riding(near: f32, sharpens: bool, wanted: impl Fn(usize) -> bool) -> Line {
        let mut l = scattered(near, wanted);
        l.is_like(25e6, 0.1);
        l.takes_along(true);
        l.flies(true);
        l.sharpens(sharpens);
        l
    }

    #[test]
    fn what_is_needed_anyway_rides_along() {
        // A piece at 50 m is needed from here, and one at 5 km isn't.
        let asked = |near: f32, sharpens: bool, change: &dyn Fn(&mut Line)| {
            let mut l = riding(near, sharpens, |i| i == 50);
            change(&mut l);
            let f = l.next(0.0).unwrap();
            assert!(f.wanted && f.pieces.contains(&50));
            f.pieces
        };
        let nothing = |_: &mut Line| {};
        assert_eq!(asked(50.0, true, &nothing), 48..54, "128 KB until the picture is sharp");
        assert_eq!(asked(5_000.0, true, &nothing), 50..51, "and nothing that isn't needed yet");
        assert_eq!(asked(5_000.0, false, &nothing).len(), 12, "then 256 KB of anything");
        let slow = |l: &mut Line| l.rate = 6.25e6;
        assert_eq!(asked(50.0, true, &slow).len(), 3, "62 KB at 50 Mbit/s");
        for sharpens in [true, false] {
            let alone = |why: &str, change: &dyn Fn(&mut Line)| {
                assert_eq!(asked(50.0, sharpens, change), 50..51, "{why}");
            };
            alone("a phone's line", &|l| l.takes_along(false));
            alone("whoever loads gently", &|l| l.gently(true));
            alone("a line that nobody knows", &|l| l.rate = 0.0);
            alone("while zones open that the first picture shows", &|l| l.fronts_first(true));
            alone("past the first limit", &|l| l.set_limit(Limit::Careful));
            alone("near the last one", &|l| l.set_left(1 << 20));
            alone("what one has to see to fly", &|l| l.want(0, 50, 2.0 * HURRIES));
            alone("no room on the disk", &|l| l.set_room(0));
            alone("what came before", &|l| l.files[0].came.fill(true));
            alone("the coarse look", &|l| {
                l.order.clear();
                l.files[0].pieces.iter_mut().for_each(|p| p.first = true);
            });
            alone("answers that ended in it", &|l| l.files[0].short[50] = 1);
            // On one side only.
            let left = asked(50.0, sharpens, &|l| l.files[0].states[51] = State::Here);
            let right = asked(50.0, sharpens, &|l| l.files[0].states[49] = State::Asked);
            assert_eq!((left.end, right.start), (51, 50));
            assert!(left.len() > 5 && right.len() > 5);
        }
    }

    #[test]
    fn after_a_jump_nothing_rides_along_until_the_ground_stands() {
        let mut l = riding(50.0, false, |i| i % 30 == 10);
        l.flies(false);
        assert_eq!(l.next(0.0).unwrap().pieces.len(), 1);
        l.flies(true);
        // Somebody may stand there in a moment, and then does.
        for rank in [GROUND_SOON, GROUND] {
            l.want(0, 99, rank);
            assert_eq!(l.with_riders(0, 40, 40..41), 40..41);
        }
        let ground = l.next(0.0).unwrap();
        assert_eq!(ground.pieces, 99..100, "it comes alone");
        assert_eq!(l.with_riders(0, 40, 40..41), 40..41, "it's under way");
        finish(&mut l, &ground);
        assert!(l.next(0.0).unwrap().pieces.len() > 5);
    }

    #[test]
    fn what_rides_along_holds_up_nothing() {
        let mut l = riding(50.0, true, |i| i == 50);
        let f = l.next(0.0).unwrap();
        assert_eq!((f.pieces.len(), l.under_way(true)), (6, 20 << 10));
        assert_eq!(l.coming[0].rides, 100 << 10);
        // It comes, one piece after the other, and the count comes out even.
        for i in f.pieces.clone() {
            assert_eq!(l.came(0, i), i == 50, "only one of them was wanted");
        }
        assert_eq!((l.under_way(true), l.coming[0].rides), (0, 0));
        l.over(&f, false, 0.0);
        assert_eq!(l.on_way, 0);
    }

    /// Dice that fall the same way each time.
    fn dice(seed: u64) -> impl FnMut(u64) -> u64 {
        let mut dice = seed * 7_919 + 1;
        move |n| {
            dice ^= dice << 13;
            dice ^= dice >> 7;
            dice ^= dice << 17;
            dice % n
        }
    }

    #[test]
    fn what_is_wanted_is_never_asked_for_later_because_something_rides_along() {
        let (mut fewer, mut all) = (0, 0);
        for seed in 0..2_000 {
            // By piece, after how many answers it was asked for. And how many requests that took.
            let visit = |along: bool| {
                let mut roll = dice(seed);
                let sharpens = roll(2) == 0;
                let mut l = riding(50.0, sharpens, |_| false);
                l.takes_along(along);
                l.is_like([1.25e6, 6.25e6, 25e6][roll(3) as usize], 0.05);
                // Only what is wanted counts here.
                l.order.clear();
                let share = 2 + roll(12);
                for i in 0..100 {
                    match roll(share) {
                        0 => l.want(0, i, roll(90) as f32),
                        1 if roll(3) == 0 => l.want(0, i, -0.01 * (1 + roll(90)) as f32),
                        2 if roll(3) == 0 => l.files[0].states[i] = State::Here,
                        3 if roll(9) == 0 => l.files[0].came[i] = true,
                        _ => {}
                    }
                }
                let wanted: Vec<usize> = (0..100).filter(|&i| l.files[0].wanted[i] < f32::INFINITY).collect();
                let (mut asked, mut under_way) = (vec![usize::MAX; 100], std::collections::VecDeque::new());
                let mut requests = 0;
                for turn in 0..200 {
                    while let Some(f) = l.next(0.0) {
                        requests += 1;
                        f.pieces.clone().for_each(|i| asked[i] = asked[i].min(turn));
                        under_way.push_back(f);
                    }
                    let Some(f) = under_way.pop_front() else {
                        break;
                    };
                    finish(&mut l, &f);
                }
                (wanted.into_iter().map(|i| (i, asked[i])).collect::<Vec<_>>(), requests)
            };
            let ((old, before), (new, after)) = (visit(false), visit(true));
            for (o, n) in old.iter().zip(&new) {
                assert!(o.0 == n.0 && n.1 <= o.1, "seed {seed}, piece {}: {} for {}", o.0, n.1, o.1);
            }
            assert!(after <= before, "seed {seed}");
            (fewer, all) = (fewer + after, all + before);
        }
        assert!(fewer < all, "{fewer} requests for {all}");
    }

    #[test]
    fn nothing_that_rides_along_comes_twice_also_when_a_request_breaks_off() {
        for seed in 0..2_000 {
            let mut roll = dice(seed);
            let mut l = riding(50.0, seed % 2 == 0, |_| false);
            l.order.clear();
            let (mut now, mut under_way): (f64, Vec<Fetch>) = (0.0, Vec::new());
            let mut came = [0; 100];
            for turn in 0..400 {
                // In the end nothing breaks any more.
                let ends = turn >= 200;
                now += 1.0;
                l.flies(roll(8) > 0);
                if !ends {
                    l.want(0, roll(100) as usize, roll(90) as f32 - 5.0);
                }
                while let Some(f) = l.next(now) {
                    for i in f.pieces.clone() {
                        assert_eq!(came[i], 0, "seed {seed}: {i} is here");
                        let twice = under_way.iter().any(|u| u.pieces.contains(&i));
                        assert!(!twice, "seed {seed}: {i} is on its way");
                    }
                    under_way.push(f);
                }
                if under_way.is_empty() {
                    continue;
                }
                let f = under_way.swap_remove(roll(under_way.len() as u64) as usize);
                // As far as it came it counts, and only the rest is asked for again.
                let breaks = !ends && roll(3) == 0;
                let some = if breaks { roll(f.pieces.len() as u64) as usize } else { f.pieces.len() };
                for i in f.pieces.clone().take(some) {
                    l.came(0, i);
                    came[i] += 1;
                }
                l.over(&f, breaks, now);
            }
            assert!(under_way.is_empty() && l.coming.is_empty(), "seed {seed}");
            let lost = (0..100).filter(|&i| l.files[0].wanted[i] < f32::INFINITY).count();
            assert_eq!(lost, 0, "seed {seed}: somebody waits still");
            assert!(came.iter().all(|&n| n < 2));
        }
    }

    /// All that a phone asks for on made-up visits, as one number.
    fn a_phones_visits(gently: bool) -> u64 {
        let mut sum = 0xcbf2_9ce4_8422_2325u64;
        for seed in 0..300 {
            let mut roll = dice(seed);
            let mut at = 100;
            let mut pieces = Vec::new();
            for _ in 0..200 {
                let len = 1 + roll(40 << 10) as u32;
                let model = roll(3) == 0;
                let ball = match model {
                    true => [0.0, 0.0, 0.0, 800.0],
                    false => [roll(1_600) as f32 - 800.0, 0.0, roll(1_600) as f32 - 800.0, 20.0],
                };
                pieces.push(Piece { at, len, ball, error: roll(1_000) as f32 * 1e-3, first: at < 200_000 });
                at += len as u64 + if roll(20) == 0 { 5_000 } else { 0 };
            }
            let mut l = Line::new(1);
            l.add(0, pieces, &[], vec![[0.0; 3]]);
            l.set_room(1 << 30);
            l.gently(gently);
            l.sharpens(true);
            l.view_first(20.0);
            l.is_like(6.25e6, 0.05);
            l.aim([0.0; 3], 0.0);
            let mut under_way = Vec::new();
            for turn in 0..150 {
                let now = turn as f64 * 0.5;
                l.sharpens(turn < 60);
                if turn % 40 == 39 {
                    l.aim([roll(800) as f32, 0.0, 0.0], 50.0);
                }
                for _ in 0..roll(12) {
                    l.want(0, roll(200) as usize, roll(100) as f32 - 20.0);
                }
                while let Some(f) = l.next(now) {
                    for v in [f.bytes.start, f.bytes.end, f.wanted as u64] {
                        sum = (sum ^ v).wrapping_mul(0x100_0000_01b3);
                    }
                    under_way.push(f);
                }
                if !under_way.is_empty() {
                    let f: Fetch = under_way.swap_remove(roll(under_way.len() as u64) as usize);
                    finish(&mut l, &f);
                }
            }
        }
        sum
    }

    /// The first number, for whoever loads gently, is that of fbf9bbdc6, from before models had places and neighbours rode along. The test was meant for
    /// 1963c9e1, which wasn't found in our clones; fbf9bbdc6 is the join of it, with this file as it was to the byte where 1963c9e1 began.
    /// The second is another one since 57, acee2d6d7, on purpose: until the picture is sharp twice as much is under way. In these 300 visits that is
    /// 1,236,763,201 bytes instead of 1,236,204,699, in 37,132 requests instead of 38,296, and 1,024 MB instead of 985 MB of them in the first 30 s.
    /// With `FILLS_AT_FIRST` at 1 it is still 18094372872896622991, as on fbf9bbdc6 (30 December).
    #[test]
    fn a_phone_asks_for_the_same_to_the_byte() {
        const BEFORE: [u64; 2] = [8008078036728007771, 1543857095592044647];
        assert_eq!([true, false].map(a_phones_visits), BEFORE);
    }

    #[test]
    fn a_model_is_planned_by_its_nearest_copy() {
        use stream::costs::Clump;
        let at = |model: u32, x: f32, big: f32| Clump {
            at: [x, 0.0, 0.0],
            curve: model,
            big,
            ..Clump::default()
        };
        let planned = |told: bool, eye: f32| {
            // Of models: they may stand anywhere within 3 km.
            let piece = |i: u64| Piece {
                at: 100 + i * 20 * KB as u64,
                len: 20 * KB,
                ball: [0.0, 0.0, 0.0, 3_000.0],
                error: 0.1,
                first: false,
            };
            let mut l = Line::new(1);
            l.add(0, (0..4).map(piece).collect(), &[], vec![[0.0; 3]]);
            let clumps = [at(1, 2_000.0, 0.0), at(2, 600.0, 0.0), at(3, 2_000.0, 2.0)];
            // Nobody has said a word about the last one.
            l.stands(0, told.then(|| Spots::of(&clumps, &[[0, 1], [1, 2], [2, 3]])));
            l.set_room(1 << 30);
            l.aim([eye, 0.0, 0.0], 100.0);
            assert_eq!(l.order.len(), 4, "all of it comes, wherever it stands");
            l.files[0].ahead.clone()
        };
        assert_eq!(planned(false, 0.0), [0.0; 4], "as before");
        // A metre of error counts up to 1,000 m, and four times as far where the copy is four times as large.
        assert_eq!(planned(true, 0.0), [19.0, 5.0, 16.0, 0.0]);
        // From between the copies: 900 m to both ends, 500 m to the one behind. Further than two cells off nothing is planned.
        assert_eq!(planned(true, 1_100.0), [8.0, 4.0, 5.0, 0.0]);
    }

    #[test]
    fn what_is_here_already_is_loaded_again_only_where_that_saves_a_request() {
        // Between the first piece and the others of a zone that is loaded ahead lie so many that are here.
        let asked = |here: usize| {
            let mut l = scattered(5_000.0, |_| false);
            (1..=here).for_each(|i| l.files[0].states[i] = State::Here);
            let f = l.next(0.0).unwrap();
            assert!(!f.wanted && f.pieces.start == 0);
            // Whoever has them never hears that they came again.
            assert!((1..=here).all(|i| l.is_here(0, i) && !l.is_asked(0, i)));
            l.over(&f, false, 0.0);
            assert!((1..=here).all(|i| l.is_here(0, i)), "and they stay here");
            f.pieces.len()
        };
        assert_eq!([asked(2), asked(3)], [12, 1]);
        // Where somebody waits, no byte comes twice.
        let mut l = scattered(5_000.0, |i| i == 0 || i == 2);
        l.files[0].states[1] = State::Here;
        assert_eq!(l.next(0.0).unwrap().pieces, 0..1);
    }

    #[test]
    fn of_the_most_urgent_pieces_those_with_wanted_neighbours_go_first() {
        let mut l = scattered(5_000.0, |i| i == 0 || (50..60).contains(&i));
        assert_eq!(l.next(0.0).unwrap().pieces, 50..60);
        assert_eq!(l.next(0.0).unwrap().pieces, 0..1, "and then the other one");
        // What is missing in the picture waits for nobody.
        for rank in [-1.0, 2.0 * HURRIES] {
            let mut l = scattered(5_000.0, |i| (50..60).contains(&i));
            l.want(0, 0, rank);
            assert_eq!(l.next(0.0).unwrap().pieces, 0..1);
        }
    }

    #[test]
    fn until_the_picture_is_sharp_less_comes_along() {
        // Of 20 KB each, so many lie between the first piece and the next one that is wanted.
        let asked = |between: usize, rank: f32, sharpens: bool| {
            let mut l = scattered(5_000.0, |_| false);
            l.is_like(6.25e6, 0.1); // so that a request may be larger than what lies between
            l.sharpens(sharpens);
            l.want(0, 0, rank);
            l.want(0, between + 1, rank);
            l.next(0.0).unwrap().pieces.len()
        };
        assert_eq!(asked(1, -5.0, true), 1, "missing in the picture");
        for (rank, sharpens) in [(-5.0, false), (5.0, true)] {
            assert_eq!([2, 3].map(|n| asked(n, rank, sharpens)), [4, 1]);
        }
        assert_eq!([12, 13].map(|n| asked(n, 5.0, false)), [14, 1]);
    }

    #[test]
    fn what_is_missing_in_the_picture_waits_for_nothing() {
        let mut l = scattered(5_000.0, |i| i < 60);
        let first = [0; 5].map(|_| l.next(0.0).unwrap());
        assert!(first.iter().all(|f| f.wanted));
        l.want(0, 90, 1.0);
        assert_eq!(l.next(0.0), None, "enough is under way");
        for i in [70, 80] {
            l.want(0, i, -0.1);
            assert_eq!(l.next(0.0).unwrap().pieces, i..i + 1);
        }
    }

    /// Something near is wanted all the time, and an answer takes `alone` seconds and what lies before it in the row.
    /// How many bytes go ahead at once, every half second.
    fn in_a_row(l: &mut Line, from: f64, seconds: f64, alone: f64) -> Vec<u64> {
        const RATE: f64 = 8e6;
        let (mut row, mut free, mut seen) = (Vec::<(f64, f64, Fetch)>::new(), from, Vec::new());
        for tick in 0..(seconds * 50.0) as usize {
            let now = from + tick as f64 / 50.0;
            while row.first().is_some_and(|r| r.1 <= now) {
                let (asked, end, fetch) = row.remove(0);
                l.answered(end - asked, now);
                finish(l, &fetch);
            }
            if tick % 25 == 0 {
                l.measured(RATE);
                l.want(
                    0,
                    l.files[0]
                        .states
                        .iter()
                        .position(|s| *s == State::Missing)
                        .unwrap(),
                    1.0,
                );
                seen.push(l.under_way(false));
            }
            while let Some(f) = l.next(now) {
                let begins = f64::max(free, now + alone);
                free = begins + (f.bytes.end - f.bytes.start) as f64 / RATE;
                row.push((now, begins, f));
            }
        }
        row.iter().for_each(|(_, _, fetch)| finish(l, fetch));
        seen
    }

    #[test]
    fn a_long_row_of_answers_is_no_reason_to_ask_for_more() {
        let mut l = alike(40_000, false);
        l.aim([0.0; 3], 100.0);
        in_a_row(&mut l, 100.0, 60.0, 0.05);
        assert!(l.first_byte < 0.2, "{} s", l.first_byte);
        assert!(l.fills() < 3_200_000);
    }

    #[test]
    fn a_line_that_gets_longer_is_known_soon_and_a_shorter_one_at_once() {
        let mut l = alike(40_000, false);
        l.aim([0.0; 3], 100.0);
        in_a_row(&mut l, 100.0, 20.0, 0.02);
        assert!(l.first_byte < 0.1, "{} s", l.first_byte);
        in_a_row(&mut l, 120.0, 2.0 * KNOWN, 0.15);
        assert!(l.first_byte >= 0.15, "{} s", l.first_byte);
        l.answered(0.02, 150.0);
        assert_eq!(l.first_byte, 0.02);
    }

    #[test]
    fn while_the_line_is_looked_at_it_never_stands_still() {
        let mut l = alike(4_000, false);
        l.aim([0.0; 3], 100.0);
        l.answered(0.05, 0.0);
        l.measured(8e6);
        // The time is over, and nothing at all is under way: the first request goes, and shows it.
        l.want(0, 5, 1.0);
        let first = l.next(20.0).unwrap();
        assert!(first.wanted);
        assert_eq!(l.next(20.0), None, "nothing beside it");
        finish(&mut l, &first);
        let ahead = l.next(20.1).unwrap();
        assert!(!ahead.wanted);
        assert_eq!(l.next(20.1), None);
        l.answered(0.3, 20.5);
        assert!(l.next(20.5).is_some());
    }

    #[test]
    fn once_the_picture_is_sharp_a_few_requests_bring_what_nobody_sees() {
        // Every one of them too far from the next.
        for (sharpens, most) in [(true, 25), (false, UNSEEN)] {
            let mut l = scattered(5_000.0, |i| i % 4 == 0);
            l.set_gap(0);
            l.sharpens(sharpens);
            let all = std::iter::from_fn(|| l.next(0.0)).take_while(|f| f.wanted);
            assert_eq!(all.count(), most);
        }
    }

    #[test]
    fn until_the_picture_is_sharp_more_is_under_way_in_requests_as_small() {
        let mut l = alike(1_000, false);
        l.aim([0.0; 3], 100.0);
        l.is_like(6.25e6, 0.1);
        l.sharpens(true);
        let all: Vec<Fetch> = std::iter::from_fn(|| l.next(0.0)).collect();
        let largest = all.iter().map(|f| f.bytes.end - f.bytes.start).max().unwrap();
        assert!(largest <= l.fills(), "{largest} bytes in one");
        let (all, usual) = (l.under_way(false), l.fills());
        assert!((2 * usual..=3 * usual).contains(&all), "{all} bytes under way, {usual} are usual");
    }

    #[test]
    fn until_the_picture_is_sharp_requests_stay_small() {
        let mut l = line_of(200);
        l.is_like(6.25e6, 0.1);
        l.sharpens(true);
        assert_eq!([true, false].map(|w| l.request_bytes(w)), [LEAST, 625_000]);
        l.sharpens(false);
        assert_eq!(
            [true, false].map(|w| l.request_bytes(w)),
            [MOST[0], 15_625_000]
        );
    }

    #[test]
    fn while_enough_is_under_way_what_is_wanted_collects_into_one_request() {
        let mut l = scattered(5_000.0, |i| i < 60);
        // 240 KB each.
        let first = [0; 5].map(|_| l.next(0.0).unwrap());
        assert!(first.iter().all(|f| f.wanted && f.pieces.len() == 12));
        // One more at a time is wanted, and none of them goes alone.
        for i in 90..96 {
            l.want(0, i, 0.0);
            assert_eq!(l.next(0.0), None);
        }
        // Only what the second store has needs no line.
        l.stashed(0, 95, true);
        let f = l.next(0.0).unwrap();
        assert!(f.stashed && f.pieces == (95..96));
        finish(&mut l, &first[0]);
        assert_eq!(l.next(0.0).unwrap().pieces, 90..95);
    }

    #[test]
    fn a_pause_that_the_server_asked_for_stops_all_but_the_second_store() {
        let mut l = alike(4, false);
        l.aim([0.0; 3], 0.0);
        l.pause(true);
        assert_eq!(l.next(0.0), None, "nothing ahead");
        l.stashed(0, 2, true);
        l.want(0, 0, 0.0);
        l.want(0, 2, 1.0);
        let f = l.next(0.0).unwrap();
        assert!(f.stashed && f.pieces == (2..3));
        finish(&mut l, &f);
        assert_eq!(l.next(1e6), None, "however long it takes");
        l.pause(false);
        assert!(l.next(1e6).unwrap().pieces.contains(&0));
        // A file that was given up is no exception.
        let mut l = given_up();
        l.pause(true);
        assert_eq!(l.next(1e6), None);
        l.pause(false);
        assert!(l.next(1e6).is_some());
    }

    #[test]
    fn no_more_is_loaded_ahead_than_fits_on_disk() {
        let mut l = line_of(40);
        l.set_room(1_050 * KB as u64);
        l.aim([0.0; 3], 100.0);
        let mut came = Vec::new();
        while let Some(f) = l.next(0.0) {
            came.extend(f.pieces.clone());
            finish(&mut l, &f);
        }
        came.sort_unstable();
        assert_eq!(came, (0..10).collect::<Vec<_>>(), "the nearest");
        // What had to go comes again only if it is among those that fit, or wanted.
        l.gone(0, 3);
        l.gone(0, 30);
        l.aim([0.0; 3], 100.0);
        assert_eq!(l.next(0.0).unwrap().pieces, 3..4);
        assert_eq!(l.next(0.0), None);
        l.want(0, 30, 1.0);
        assert_eq!(l.next(0.0).unwrap().pieces, 30..31);
        // Without a disk nothing is loaded ahead at all.
        let mut l = line_of(40);
        l.set_room(0);
        l.aim([0.0; 3], 100.0);
        assert_eq!(l.next(0.0), None);
    }

    #[test]
    fn what_is_near_or_was_just_used_is_worth_most() {
        let mut l = line_of(40);
        l.set_room(1_050 * KB as u64);
        l.aim([0.0; 3], 0.0);
        l.used(0, 20, 100.0);
        l.used(0, 21, 40.0);
        let worth = [5, 20, 21, 30].map(|i| l.worth(0, i, 100.0));
        assert_eq!(worth, [1.0, 0.5, 0.25, 0.0]);
        // Once the camera is over there, it's the other way round.
        l.aim([300.0, 0.0, 0.0], 0.0);
        assert!(l.worth(0, 30, 100.0) == 1.0 && l.worth(0, 15, 100.0) == 0.0);
    }

    #[test]
    fn a_failed_request_waits_and_then_asks_for_what_is_missing() {
        let mut l = line_of(6);
        l.want(0, 3, 0.0);
        l.want(0, 4, 0.0);
        let f = l.next(10.0).unwrap();
        assert_eq!(f.pieces, 3..5);
        l.came(0, 3);
        assert_eq!(l.over(&f, true, 10.0), 1.0);
        assert_eq!(l.next(10.5), None);
        let f = l.next(11.0).unwrap();
        assert_eq!(f.pieces, 4..5);
        assert_eq!(l.over(&f, true, 11.0), 2.0);
        assert_eq!(l.pause_until(), 13.0);
        let f = l.next(13.0).unwrap();
        finish(&mut l, &f);
        assert!(l.is_here(0, 3) && l.is_here(0, 4));
        assert_eq!(l.running, [0, 0]);
    }

    #[test]
    fn a_piece_that_keeps_coming_damaged_is_given_up() {
        let mut l = line_of(3);
        l.want(0, 2, 0.0);
        for n in 1..=DAMAGED {
            l.want(0, 2, 0.0);
            let f = l.next(0.0).unwrap();
            finish(&mut l, &f);
            assert_eq!(l.damaged(0, 2), n == DAMAGED);
        }
        assert!(l.is_broken(0, 2));
        assert_eq!(l.next(0.0), None);
    }

    #[test]
    fn the_nearest_place_counts_and_what_is_on_disk_stays_there() {
        let mut l = Line::new(2);
        let fine = |x: f32, at: u64| Piece {
            at,
            len: 300 * KB,
            ball: [x, 0.0, 0.0, 1.0],
            ..Piece::default()
        };
        let both = vec![fine(0.0, 0), fine(200.0, 400 * KB as u64)];
        let mut places = vec![[9_000.0, 0.0, 0.0]; 20];
        places.push([500.0, 0.0, 0.0]);
        l.add(0, both.clone(), &[], places);
        l.add(1, both.clone(), &[true, false], vec![[0.0; 3]]);
        l.set_room(u64::MAX);
        l.aim([690.0, 0.0, 0.0], 100.0);
        let mut order = Vec::new();
        while let Some(f) = l.next(0.0) {
            order.push((f.zone, f.pieces.start));
            finish(&mut l, &f);
        }
        assert_eq!(order, [(0, 1), (0, 0), (1, 1)]);
    }

    #[test]
    fn requests_are_as_large_as_the_line_is_fast() {
        let mut l = line_of(200);
        assert_eq!([true, false].map(|w| l.request_bytes(w)), [LEAST; 2]);
        l.is_like(6.25e6, 0.1);
        assert_eq!(
            [true, false].map(|w| l.request_bytes(w)),
            [MOST[0], 15_625_000]
        );
        l.is_like(1e9, 0.1);
        assert_eq!([true, false].map(|w| l.request_bytes(w)), MOST);
        // On a slow line none keeps the others waiting for long.
        let mut l = line_of(200);
        l.is_like(6e5, 0.1);
        assert_eq!(
            [true, false].map(|w| l.request_bytes(w)),
            [LEAST, 1_500_000]
        );
    }

    /// A coarse look, a piece with so much error that it would be needed at once, and a fine one.
    fn three_pieces() -> Vec<Piece> {
        let piece = |i: u64, error: f32| Piece {
            at: i * 400 * KB as u64,
            len: 300 * KB,
            ball: [0.0, 0.0, 0.0, 1.0],
            error,
            first: i == 0,
        };
        vec![piece(0, 9.0), piece(1, 5.0), piece(2, 0.001)]
    }

    /// Everything that comes now, as zones and pieces.
    fn all_of(l: &mut Line) -> Vec<(usize, usize)> {
        let mut order = Vec::new();
        while let Some(f) = l.next(0.0) {
            order.extend(f.pieces.clone().map(|i| (f.zone, i)));
            finish(l, &f);
        }
        order
    }

    #[test]
    fn the_cells_around_come_whole_and_those_further_out_only_when_wanted() {
        let mut l = Line::new(3);
        let cells = |n: f32| vec![[n * CELL_METRES, 0.0, 0.0]];
        l.add(0, three_pieces(), &[], cells(3.0));
        l.add(1, three_pieces(), &[], cells(2.0));
        l.add(2, three_pieces(), &[true], cells(0.0));
        l.set_room(u64::MAX);
        l.aim([0.0; 3], 0.0);
        l.want(2, 2, -10.0);
        assert!(!l.is_idle());
        let mut order = all_of(&mut l);
        assert_eq!(order[..2], [(1, 0), (2, 2)], "coarse, then wanted");
        assert_eq!(order.pop(), Some((0, 0)), "coarse, but out there");
        order[2..].sort_unstable();
        assert_eq!(order[2..], [(1, 1), (1, 2), (2, 1)]);
        assert!(l.is_idle());
        assert!(l.rest().all(|[_, missing, _]| missing == 0));
        assert!(!l.is_whole());
        // Seen from afar it still comes, but nothing beside it.
        l.want(0, 1, 1.0);
        assert_eq!(all_of(&mut l), [(0, 1)]);
        // And all of it once the player is a cell nearer.
        l.aim([CELL_METRES, 0.0, 0.0], 0.0);
        assert_eq!(all_of(&mut l), [(0, 2)]);
        assert!(l.is_whole());
    }

    #[test]
    fn of_what_is_only_seen_from_afar_the_farthest_goes_first() {
        let mut l = Line::new(4);
        for (z, away) in [0.0, 3.0, 9.0, 40.0].into_iter().enumerate() {
            let place = vec![[away * CELL_METRES, 0.0, 0.0]];
            l.add(z, three_pieces(), &[true; 3], place);
        }
        l.set_room(u64::MAX);
        l.aim([0.0; 3], 0.0);
        let now = 100.0;
        l.used(3, 0, now);
        let coarse = [0, 1, 2, 3].map(|z| l.worth(z, 0, now));
        assert!(coarse.is_sorted_by(|a, b| a > b), "{coarse:?}");
        let open = [0, 1, 2, 3].map(|z| l.worth_open(z, now));
        assert!(open.is_sorted_by(|a, b| a > b), "{open:?}");
        assert!((0..4).all(|z| open[z] > coarse[z]), "a front goes last");
        assert!(
            l.worth(1, 1, now) < coarse[3],
            "detail out there goes before"
        );
        assert_eq!(
            l.opening(0),
            Some(l.pieces(0)[0].at + l.pieces(0)[0].len as u64)
        );
        assert_eq!(Line::new(1).opening(0), None);
    }

    #[test]
    fn five_by_five_cells_are_around_also_at_corners_and_on_borders() {
        // One kind of zone in each cell, 9 x 9 of them.
        let cells = || (0..81).map(|i| [i % 9 - 4, i / 9 - 4]);
        let around = |x: f32, z: f32| {
            let mut l = Line::new(81);
            for (kind, cell) in cells().enumerate() {
                let place = [
                    cell[0] as f32 * CELL_METRES,
                    0.0,
                    cell[1] as f32 * CELL_METRES,
                ];
                l.add(kind, three_pieces(), &[true], vec![place]);
            }
            l.set_room(u64::MAX);
            l.aim([x, 700.0, z], 500.0);
            let come: Vec<_> = l.rest().zip(cells()).filter(|(r, _)| r[1] > 0).collect();
            let side = |k: usize| {
                let all = || come.iter().map(|(_, c)| c[k]);
                (all().min().unwrap(), all().max().unwrap())
            };
            (come.len(), side(0), side(1))
        };
        assert_eq!(around(0.0, 0.0), (25, (-2, 2), (-2, 2)));
        assert_eq!(around(281.0, -281.0), (25, (-2, 2), (-2, 2)));
        assert_eq!(around(281.25, 0.0), (25, (-1, 3), (-2, 2)), "on the border");
        assert_eq!(around(-281.25, 300.0), (25, (-3, 1), (-1, 3)));
    }

    #[test]
    fn one_of_many_places_in_a_corner_is_enough() {
        // Four others are nearer, each just outside.
        let far = [[-3, 0], [0, -3], [-3, -1], [-1, -3], [2, 2]];
        let places = far.map(|c| [c[0] as f32 * CELL_METRES, 0.0, c[1] as f32 * CELL_METRES]);
        for (n, comes) in [(4, 0), (5, 2)] {
            let mut l = Line::new(1);
            l.add(0, three_pieces(), &[true], places[..n].to_vec());
            l.set_room(u64::MAX);
            l.aim([-270.0, 0.0, -270.0], 0.0);
            assert_eq!(all_of(&mut l).len(), comes);
        }
    }

    #[test]
    fn a_full_disk_leaves_nothing_to_wait_for() {
        let piece = |i: u64| Piece {
            at: i * 10,
            len: 10,
            ..Piece::default()
        };
        let mut line = Line::new(1);
        line.add(0, (0..5).map(piece).collect(), &[], vec![[0.0; 3]]);
        line.set_room(1_000);
        line.aim([0.0; 3], 0.0);
        assert_eq!(line.rest().next(), Some([0, 50, 50]));
        line.set_room(0);
        assert_eq!(line.rest().next(), Some([0; 3]));
        assert_eq!(line.next(0.0), None);
        line.want(0, 3, 1.0);
        assert!(line.next(0.0).is_some_and(|f| f.wanted));
    }
}
