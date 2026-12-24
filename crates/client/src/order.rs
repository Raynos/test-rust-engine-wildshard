//! What to download next, and in how large pieces.
//!
//! A zone's file comes in **pieces**, each a segment of pages or tiles, in any order. What the
//! streamer asks for is *wanted*; the rest of all zones in the 5 x 5 cells around the player is loaded
//! *ahead* of the flight, onto the disk, at once and as fast as the line can. What is seen there decides
//! only the order, never whether something comes: whoever waited until it is needed would meet it
//! unloaded on a slow line. Zones further out aren't loaded ahead, or a world of 100 kinds would come
//! whole.
//!
//! First comes the coarse look of every zone, then what is wanted, then the rest of the zones around.
//! Wanted pieces and the others have requests of their own, so none waits behind a long line of
//! others, and nothing new is loaded ahead while something wanted has no request yet.
//!
//! No browser code here: `loader` fetches what [`Line::next`] says, and tells what came of it.

use std::cell::Cell;
use std::ops::Range;

use gpu::rows::CELL_METRES;

use crate::openings::FAR_MOST;
use crate::tally::{Limit, Why};

/// Requests at once: for what is wanted, and for what is loaded ahead. Wanted pieces are small and
/// lie scattered, so many have to be on their way at once to fill the line. One connection takes
/// them all with HTTP/2; without it the browser sends six and keeps the rest waiting.
pub const REQUESTS: [usize; 2] = [32, 4];
/// Bytes of a request, at least and at most, while there are neighbours to fill it with.
const LEAST: u64 = 256 << 10;
const MOST: u64 = 4 << 20;
/// Bytes between two wanted pieces that are fetched with them, rather than asking twice.
const GAP: u64 = 64 << 10;
/// Metres at which a metre of error is wanted away. As in the streamer.
const REACH: f32 = 1_000.0;
/// Metres a second that the flight ahead is planned for, at least.
const SPEED: f32 = 100.0;
/// Zones that stand at most so many cells away, to each side, are loaded ahead and no others: the
/// 5 x 5 cells around the player.
pub const AROUND: i32 = 2;
/// Pieces ahead go into one request if they are needed within so many seconds of each other.
const TOGETHER: f32 = 4.0;
/// While somebody waits for the first view, the line counts as full once so many times the bytes are under
/// way that it brings until an answer begins.
const FULL: f64 = 2.0;
/// Before trying again after a request that failed, in seconds.
const PAUSES: [f64; 5] = [1.0, 2.0, 4.0, 8.0, 15.0];
/// So often may a server say that it has another file or none. Answers within so many seconds of
/// each other count once.
const OTHERS: u8 = 2;
const AT_ONCE: f64 = 0.5;
/// So often may a piece come damaged.
const DAMAGED: u8 = 5;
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
    /// After failures: how many in a row, and nothing is asked before this time.
    failed: usize,
    not_before: f64,
    /// By piece: among the first to be needed that fit on disk together.
    fits: Vec<bool>,
    /// By piece: when the streamer last used it, in seconds. Below zero: never.
    used: Vec<f32>,
    /// By piece: it was here at some time on this visit, so to load it would be to load it again.
    came: Vec<bool>,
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
    pub why: Why,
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
    /// Bytes a second, and seconds until the first byte of an answer.
    rate: f64,
    first_byte: f64,
    /// Bytes on disk for what is loaded ahead. 0: nothing is.
    room: u64,
    /// The visit has downloaded too much.
    limit: Limit,
    /// Requests made so far.
    asked: u32,
    /// Bytes that may still come until the limit, and bytes of all requests under way.
    left: u64,
    on_way: u64,
    /// The next request would go past the limit.
    full: bool,
    /// Something that was loaded ahead isn't here any more, and is in no line.
    lacks: bool,
    /// Until then somebody waits for the first view.
    view_until: f64,
    /// Until then zones are being opened, and nothing is loaded ahead beside that.
    open_until: f64,
    /// The most that the line brought lately, bytes a second. While little is asked for `rate` says little.
    best: f64,
    /// What comes ahead is planned by need: then it lies scattered.
    by_need: bool,
}

/// How the eye travels: metres a second, east and south.
pub type Way = [f32; 2];
/// How many pixels a shape may be wrong by: the streamer's own limit first, and then what a line that can't keep up
/// makes of it, step by step.
pub const LIMITS: [f32; 9] = [1.7, 2.4, 3.0, 4.0, 5.0, 7.0, 10.0, 14.0, 20.0];
/// So many metres round the eye the first of them always holds.
pub const SHARP: f32 = 150.0;
/// This share of the line may be planned for. The rest is for whatever nobody foresaw.
const PLANNED: f64 = 0.8;
/// Requests at once, of one sort, while they are too small to fill the line. HTTP/2 takes a hundred.
const SCATTERED: usize = 48;
/// So many times what the line brings until an answer begins is on its way at once.
const WAITING: f64 = 4.0;
/// Of the best that a line has shown this much still counts after half a second: half of it after a minute.
const FADES: f64 = 0.994;
/// The plan takes so much of the disk. A block is emptied only if a quarter of it may go: with more, that would be
/// pieces that are needed.
const HELD: f64 = 0.7;
/// So many seconds before it is needed a piece should be there.
const EARLY: f32 = 3.0;
/// What is due already may take so many seconds, and further ahead than so many nobody plans.
const GRACE: f64 = 4.0;
const HORIZON: f32 = 30.0;
/// What isn't due within so many seconds comes only if the disk holds all of the 5 x 5.
const SOON: f32 = 60.0;
/// Below this, in metres a second, nobody can say where the way goes.
const GOES: f32 = 5.0;

/// In how many seconds something is needed: `rel` from the eye to its middle, needed within `reach` metres of that. What
/// the way never comes near to is due after everything that it does.
fn due(rel: [f32; 3], reach: f32, way: Way) -> f32 {
    let away = rel.iter().map(|v| v * v).sum::<f32>();
    if away <= reach * reach {
        return 0.0;
    }
    let speed = way[0].hypot(way[1]);
    let left = away.sqrt() - reach;
    if speed < GOES {
        return left / SPEED;
    }
    let along = (rel[0] * way[0] + rel[2] * way[1]) / speed;
    let inside = reach * reach - (away - along * along);
    match along > 0.0 && inside > 0.0 {
        true => (along - inside.sqrt()).max(0.0) / speed,
        false => SOON + left / speed.max(SPEED),
    }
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
            used: vec![-1.0; n],
            came: (0..n).map(|i| here.get(i) == Some(&true)).collect(),
            asked_by: vec![0; n],
            pieces,
            places,
            ..File::default()
        };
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

    /// How much of what is loaded ahead has room on disk.
    pub fn set_room(&mut self, bytes: u64) {
        self.room = bytes;
        if bytes == 0 {
            self.order.clear();
            // Nobody waits for what won't come by itself any more.
            self.files.iter_mut().for_each(|f| f.fits.fill(false));
        }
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
    /// something is loaded ahead only where the line would run empty.
    pub fn view_first(&mut self, until: f64) {
        self.view_until = until;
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
        let mut all = Vec::new();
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
            for (i, p) in f.pieces.iter().enumerate() {
                if !is_around && !p.first {
                    (f.fits[i], f.ahead[i]) = (false, f32::INFINITY);
                    continue;
                }
                let away = |place: &[f32; 3]| {
                    let d: f32 = (0..3)
                        .map(|k| (place[k] + p.ball[k] - eye[k]).powi(2))
                        .sum();
                    d.sqrt() - p.ball[3]
                };
                let near = places.iter().map(away).fold(f32::INFINITY, f32::min);
                // The coarse looks of the zones around, then the rest of them, and then the coarse looks of
                // the others, the nearest first.
                let turn = match (is_around, p.first) {
                    (true, true) => 0,
                    (true, false) => 1,
                    _ => 2,
                };
                f.ahead[i] = match turn {
                    0 => -p.error,
                    1 => (near - REACH * p.error).max(0.0) / speed,
                    _ => nearest,
                };
                all.push((turn, f.ahead[i], p.error, z, i));
            }
        }
        // Of two that are needed at the same time, the coarser one comes first: without it the
        // finer one can't show.
        all.sort_unstable_by(|a, b| {
            let soon = a.0.cmp(&b.0).then(a.1.total_cmp(&b.1));
            soon.then(b.2.total_cmp(&a.2))
        });
        let mut left = self.room;
        self.order.clear();
        let mut is_far = false;
        for (turn, _, _, z, i) in all {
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

    /// Plans by need: each piece of the zones around has a moment from which the picture is wrong without it by more
    /// pixels than it may be, and the soonest comes first. How many pixels that are is worked out here: as few as the
    /// line can bring in time. Returns them, for the streamer has to go by the same.
    pub fn aim_by_need(&mut self, eye: [f32; 3], way: Way) -> f32 {
        if self.room == 0 {
            return LIMITS[0];
        }
        self.by_need = true;
        let here = cell_of(&eye);
        // Zone, piece, the metres to it by place, its reach at the sharpest, its bytes if they have to come.
        let mut all: Vec<(usize, usize, [f32; 3], f32, u32)> = Vec::new();
        let mut whole = 0u64;
        for (z, f) in self.files.iter_mut().enumerate() {
            let flat = |p: &[f32; 3]| (p[0] - eye[0]).hypot(p[2] - eye[2]) / CELL_METRES;
            f.away = f.places.iter().map(flat).fold(f32::INFINITY, f32::min);
            let around = |p: &&[f32; 3]| {
                let cell = cell_of(p);
                (0..2).all(|k| (cell[k] - here[k]).abs() <= AROUND)
            };
            let places: Vec<[f32; 3]> = f.places.iter().filter(around).copied().collect();
            f.is_around = !places.is_empty();
            f.ahead.fill(f32::INFINITY);
            f.fits.fill(false);
            for (i, p) in f.pieces.iter().enumerate().filter(|_| !places.is_empty()) {
                whole += p.len as u64;
                let missing = matches!(f.states[i], State::Missing | State::Asked);
                for place in &places {
                    let rel = [0, 1, 2].map(|k| place[k] + p.ball[k] - eye[k]);
                    all.push((z, i, rel, REACH * p.error, if missing { p.len } else { 0 }));
                }
            }
        }
        let files = &self.files;
        let when = |a: &(usize, usize, [f32; 3], f32, u32), limit: f32| {
            let sharp = a.3.min(SHARP);
            let reach = (a.3 * LIMITS[0] / limit).max(sharp);
            (due(a.2, reach + files[a.0].pieces[a.1].ball[3], way) - EARLY).max(0.0)
        };
        let keeps_up = |limit: &f32| {
            // By second: bytes that have to be there by then.
            let mut by = [0u64; HORIZON as usize + 1];
            for a in all.iter().filter(|a| a.4 > 0) {
                let t = when(a, *limit);
                if t < HORIZON {
                    by[t as usize] += a.4 as u64;
                }
            }
            let mut sum = 0;
            by.iter().enumerate().all(|(t, bytes)| {
                sum += bytes;
                sum as f64 <= PLANNED * self.best * (t as f64 + GRACE)
            })
        };
        let last = LIMITS[LIMITS.len() - 1];
        let limit = match self.rate > 0.0 {
            true => LIMITS.iter().copied().find(keeps_up).unwrap_or(last),
            false => LIMITS[0],
        };
        let mut order: Vec<(f32, f32, usize, usize)> = Vec::with_capacity(all.len());
        // What the pixels allow to come later follows as soon as the line has time for it.
        let sharp = |a| HORIZON + when(a, LIMITS[0]);
        let times: Vec<f32> = all.iter().map(|a| when(a, limit).min(sharp(a))).collect();
        for (a, t) in all.iter().zip(times) {
            let ahead = &mut self.files[a.0].ahead[a.1];
            *ahead = ahead.min(t);
        }
        all.dedup_by_key(|a| (a.0, a.1));
        for a in &all {
            let f = &self.files[a.0];
            order.push((f.ahead[a.1], f.pieces[a.1].error, a.0, a.1));
        }
        // Of two that are needed at the same time the coarser one comes first: without it the finer one can't show.
        order.sort_unstable_by(|a, b| a.0.total_cmp(&b.0).then(b.1.total_cmp(&a.1)));
        let room = (self.room as f64 * HELD) as u64;
        let holds_all = whole <= room;
        let mut left = room;
        self.order.clear();
        for (t, _, z, i) in order {
            let f = &mut self.files[z];
            left = left.saturating_sub(f.pieces[i].len as u64);
            f.fits[i] = left > 0 && (t <= SOON || holds_all);
            let again = self.limit != Limit::None && f.came[i] && t > HORIZON;
            if f.fits[i] && !again && matches!(f.states[i], State::Missing | State::Asked) {
                self.order.push((z, i));
            }
        }
        self.order.reverse();
        limit
    }

    /// Bytes that are due within so many seconds and aren't here.
    pub fn due_within(&self, seconds: f32) -> u64 {
        let all = self
            .files
            .iter()
            .filter(|f| f.is_around)
            .flat_map(|f| f.pieces.iter().zip(&f.states).zip(&f.ahead));
        let due =
            all.filter(|((_, s), t)| **t <= seconds && matches!(s, State::Missing | State::Asked));
        due.map(|((p, _), _)| p.len as u64).sum()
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
            // What is needed soonest stays longest. Above all that nobody plans for.
            (Some(true), _) if self.by_need => 0.6 + 0.4 / (1.0 + f.ahead[piece] / 10.0),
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
        self.full = false;
        if self.limit == Limit::Stop {
            return None;
        }
        if let Some(fetch) = self.try_again(now) {
            return Some(fetch);
        }
        let files = &self.files;
        self.waiting
            .retain(|&(z, i)| files[z].states[i] == State::Missing);
        let ready = |z: usize| files[z].not_before <= now;
        let left = self.left.saturating_sub(self.on_way);
        let too_much = Cell::new(false);
        // Near the limit a small piece may still come where a larger one can't.
        let may = |&&(z, i): &&(usize, usize)| {
            let asks = files[z].states[i] == State::Missing && ready(z);
            let small = files[z].pieces[i].len as u64 <= left;
            too_much.set(too_much.get() || asks && !small);
            asks && small
        };
        // The coarse look of every zone comes before anything fine.
        let mut coarse = self
            .order
            .iter()
            .rev()
            .take_while(|&&(z, i)| files[z].pieces[i].first);
        let coarse = coarse.find(may);
        if let Some(&(z, i)) = coarse {
            return self.ask(z, i, false);
        }
        let soonest = self.waiting.iter().filter(may);
        let soonest = soonest.min_by(|a, b| {
            let rank = |w: &&(usize, usize)| files[w.0].wanted[w.1];
            rank(a).total_cmp(&rank(b))
        });
        if let Some(&(z, i)) = soonest {
            return self.ask(z, i, true);
        }
        // An opening is small then, and has its place in the plan.
        if now < self.open_until && !self.by_need {
            return None;
        }
        let enough = (self.rate * self.first_byte * FULL).max(LEAST as f64);
        if now < self.view_until && self.running[0] > 0 && self.on_way as f64 >= enough {
            return None;
        }
        // One that is only asked for stays: if its request fails, it has to come again by itself.
        let over = |&(z, i): &(usize, usize)| {
            let s: State = files[z].states[i];
            matches!(s, State::Here | State::Broken)
        };
        while self.order.last().is_some_and(over) {
            self.order.pop();
        }
        let next = self.order.iter().rev().find(may).copied();
        self.full = next.is_none() && too_much.get();
        let (z, i) = next?;
        self.ask(z, i, false)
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
        if self.running[1] >= REQUESTS[1] || !self.may_try(now) {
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
                why: match f.came[piece] {
                    true => Why::AheadAgain,
                    false => Why::Ahead,
                },
            });
        }
        None
    }

    /// Fills a request with the neighbours of a piece that are needed about as soon. None if there is
    /// no free request.
    fn ask(&mut self, zone: usize, piece: usize, wanted: bool) -> Option<Fetch> {
        // Scattered pieces make small requests, and four of those leave the line empty most of the time.
        let enough = (self.best * self.first_byte * WAITING).max(LEAST as f64);
        let most = match self.by_need && (self.on_way as f64) < enough {
            true => SCATTERED,
            false => REQUESTS[!wanted as usize],
        };
        if self.running[!wanted as usize] >= most {
            return None;
        }
        let left = self.left.saturating_sub(self.on_way);
        let most = self.request_bytes(wanted).min(left);
        let f = &mut self.files[zone];
        let soon = f.ahead[piece] + TOGETHER;
        let fits = |i: usize| match wanted {
            true => f.wanted[i] < f32::INFINITY,
            // The coarse looks go by themselves, or a finer piece would hold them up.
            false => f.fits[i] && f.ahead[i] <= soon && f.pieces[i].first == f.pieces[piece].first,
        };
        let (mut from, mut to) = (piece, piece + 1);
        let end = |i: usize| f.pieces[i].at + f.pieces[i].len as u64;
        // Past the first limit nothing comes twice only because it lies beside something else.
        let once = self.limit != Limit::None;
        let missing = |i: usize| {
            let again = once && f.came[i] && f.wanted[i] == f32::INFINITY;
            // One in which an answer ended goes alone, or it would hold up its neighbours.
            let alone = f.short[i] > 0 || f.short[piece] > 0;
            f.states[i] == State::Missing && !again && !alone
        };
        let mut i = to;
        while i < f.pieces.len() && missing(i) && end(i) - f.pieces[from].at <= most {
            if fits(i) {
                to = i + 1;
            } else if end(i) - end(to - 1) > GAP {
                break;
            }
            i += 1;
        }
        let mut i = from;
        while i > 0 && missing(i - 1) && end(to - 1) - f.pieces[i - 1].at <= most {
            i -= 1;
            if fits(i) {
                from = i;
            } else if f.pieces[from].at - f.pieces[i].at > GAP {
                break;
            }
        }
        let bytes = f.pieces[from].at..end(to - 1);
        self.on_way += bytes.end - bytes.start;
        f.states[from..to].fill(State::Asked);
        let again = f.came[from..to].contains(&true);
        self.running[!wanted as usize] += 1;
        self.asked += 1;
        f.asked_by[from..to].fill(self.asked);
        Some(Fetch {
            zone,
            number: self.asked,
            pieces: from..to,
            bytes,
            wanted,
            why: match (wanted, again) {
                (true, false) => Why::Wanted,
                (false, false) => Why::Ahead,
                (true, true) => Why::WantedAgain,
                (false, true) => Why::AheadAgain,
            },
        })
    }

    /// So large that most of a request's time goes into bytes and not into waiting for the first
    /// one. The speed that is measured with small requests is too low, but each larger one raises it.
    fn request_bytes(&self, wanted: bool) -> u64 {
        let waits = if wanted { 4.0 } else { 8.0 };
        let all = self.rate * self.first_byte * waits;
        ((all / REQUESTS[!wanted as usize] as f64) as u64).clamp(LEAST, MOST)
    }

    /// How the line does: bytes a second in all, and seconds until an answer began.
    pub fn measured(&mut self, rate: f64, first_byte: f64) {
        let mix = |old: f64, new: f64| {
            if old == 0.0 {
                new
            } else {
                old + (new - old) * 0.2
            }
        };
        self.rate = mix(self.rate, rate);
        self.best = (self.best * FADES).max(self.rate);
        self.first_byte = mix(self.first_byte, first_byte);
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
        f.failed = 0;
        f.short[piece] = 0;
        f.all_short = 0;
        if f.trial.is_some() {
            f.is_back();
            self.lacks = true;
        }
        std::mem::replace(&mut f.wanted[piece], f32::INFINITY) < f32::INFINITY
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
        l.set_left(700_000 - sum);
        assert_eq!(l.next(0.0), None);
        assert!(l.is_full());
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
    fn what_is_wanted_jumps_the_queue_and_holds_up_the_rest() {
        let mut l = line_of(140);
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
        assert_eq!(
            l.next(0.0),
            None,
            "a wanted piece waits, so nothing is loaded ahead"
        );
    }

    #[test]
    fn the_first_view_gets_the_line_and_what_lies_ahead_only_fills_it() {
        // 6 MB/s and 0.1 s until an answer begins: full with 1.2 MB under way.
        let line = |wanted: usize| {
            let mut l = line_of(200);
            l.measured(6e6, 0.1);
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
            (wanted, all.len() - wanted)
        };
        assert_eq!(kinds(&mut line(14), 1.0), (14, 0), "1.4 MB under way");
        let (wanted, ahead) = kinds(&mut line(4), 1.0);
        assert!(
            wanted == 4 && (1..REQUESTS[1]).contains(&ahead),
            "{ahead} fill it"
        );
        assert_eq!(kinds(&mut line(0), 1.0), (0, REQUESTS[1]), "nobody asks");
        let mut l = line(14);
        assert_eq!(kinds(&mut l, 1.0).1, 0);
        assert_eq!(kinds(&mut l, 30.0).1, REQUESTS[1], "never for longer");
        let mut l = line(14);
        l.view_first(0.0);
        assert_eq!(kinds(&mut l, 1.0), (14, REQUESTS[1]), "one can fly");
    }

    #[test]
    fn neighbours_share_a_request_across_a_small_gap_only() {
        let mut l = Line::new(1);
        let sizes = [100, 40, 100, 100, 100];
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
        l.add(0, pieces.to_vec(), &[], vec![[0.0; 3]]);
        for i in [0, 2, 4] {
            l.want(0, i, 0.0);
        }
        assert_eq!(l.next(0.0).unwrap().pieces, 0..3, "40 KB between them");
        assert_eq!(l.next(0.0).unwrap().pieces, 4..5, "100 KB before it");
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
    fn requests_grow_until_they_fill_the_line() {
        for (line, first_byte) in [(6.25e6, 0.15), (1e6, 0.05), (4e6, 0.3)] {
            let mut l = line_of(200);
            assert_eq!(l.request_bytes(true), LEAST);
            let mut rate = 0.0;
            for _ in 0..60 {
                // What all requests at once bring, each after its wait.
                let bytes = REQUESTS[1] as f64 * l.request_bytes(false) as f64;
                rate = bytes / (first_byte + bytes / line);
                l.measured(rate, first_byte);
            }
            assert!(rate > 0.8 * line, "{rate} of {line}");
        }
        let mut l = line_of(200);
        l.measured(6.25e6, 1.35);
        assert_eq!(l.request_bytes(false), MOST);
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
        l.want(2, 2, -50.0);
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

    /// A file of `n` pieces, 1,000 bytes each, that lie one after another to the east, 100 m apart, and are wrong by so
    /// many metres. The disk holds them all.
    fn eastward(n: usize, error: f32) -> Line {
        let mut l = Line::new(1);
        let piece = |i: usize| Piece {
            at: i as u64 * 1000,
            len: 1000,
            ball: [100.0 * i as f32, 0.0, 0.0, 0.0],
            error,
            first: false,
        };
        l.add(0, (0..n).map(piece).collect(), &[], vec![[0.0; 3]]);
        l.set_room(1 << 30);
        l
    }

    #[test]
    fn the_way_says_when_something_is_needed() {
        let east = [40.0, 0.0];
        assert_eq!(due([90.0, 0.0, 0.0], 100.0, east), 0.0, "near enough now");
        assert_eq!(due([500.0, 0.0, 0.0], 100.0, east), 10.0, "straight ahead");
        let aside = due([500.0, 0.0, 99.0], 100.0, east);
        assert!(aside > 11.0 && aside < 12.5, "just touched: {aside}");
        assert!(
            due([500.0, 0.0, 101.0], 100.0, east) > SOON,
            "passed too far off"
        );
        assert!(due([-500.0, 0.0, 0.0], 100.0, east) > SOON, "behind");
        let stands = |x: f32| due([x, 0.0, 0.0], 100.0, [0.0; 2]);
        assert!(stands(300.0) < stands(400.0) && stands(400.0) < SOON);
    }

    #[test]
    fn what_the_way_comes_to_first_is_planned_first() {
        let mut l = eastward(10, 0.05);
        l.measured(1e6, 0.06);
        assert_eq!(l.aim_by_need([450.0, 0.0, 0.0], [40.0, 0.0]), LIMITS[0]);
        let order: Vec<usize> = l.order.iter().rev().map(|o| o.1).collect();
        assert_eq!(order[..2], [4, 5], "beside the eye: {order:?}");
        assert!(order.iter().position(|&i| i == 9) < order.iter().position(|&i| i == 3));
        assert_eq!(order.len(), 10, "there is room for all of it");
        assert_eq!(
            l.due_within(0.0),
            3000,
            "those two, and the one that is reached in 2.5 s"
        );
        assert_eq!(l.due_within(1e9), 10_000);
    }

    #[test]
    fn a_slow_line_gets_coarser_shapes_but_never_near_the_eye() {
        // Needed within 1,000 m at the usual limit: far more than such a line can bring.
        let mut l = eastward(40, 1.0);
        l.measured(500.0, 0.06);
        assert_eq!(
            l.aim_by_need([0.0; 3], [40.0, 0.0]),
            LIMITS[LIMITS.len() - 1]
        );
        let ahead = &l.files[0].ahead;
        assert_eq!(ahead[1], 0.0, "within {SHARP} m");
        assert!(
            ahead[9] > 0.0 && ahead[9] >= ahead[3],
            "may wait: {ahead:?}"
        );
        l.measured(1e9, 0.06);
        l.aim_by_need([0.0; 3], [40.0, 0.0]);
        assert_eq!(l.files[0].ahead[9], 0.0, "a fast line brings it now");
    }

    #[test]
    fn of_the_plan_the_disk_gives_up_last_what_is_needed_soonest() {
        let mut l = eastward(40, 0.05);
        l.measured(1e6, 0.06);
        // Room for a part of it only.
        l.set_room(20_000);
        l.aim_by_need([0.0; 3], [40.0, 0.0]);
        let planned = l.files[0].fits.iter().filter(|f| **f).count();
        assert_eq!(planned, 13, "seven tenths of the room");
        let worth = |i: usize| l.worth(0, i, 0.0);
        assert!(
            worth(0) > worth(8) && worth(8) > 0.6,
            "{} {}",
            worth(0),
            worth(8)
        );
        assert!(worth(39) < 0.6);
    }
}
