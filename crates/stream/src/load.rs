//! What to have loaded, in what order, and where it goes.

use crate::brain::{Ask, SKY_HERE_PX, Brain, COPIES, CopyIn, MOST_PACE, NEAR_BY, NEAR_SPARE, COARSEST, COARSEST_SMALL, NO_CAP, Node, STAYS, STAYS_SMALL, NEAR_LACKS, Marks, NO_SLOT, Sabotage, NearChange, ON, Sooner, PAGE_BYTES, TICKETS, Ticket, TileChange, UNSEEN, USED, FIXED, WAITED, key};
use crate::seats::{Needing, loads_to, tighter};
use crate::shaders::{LIVE_AT, PAINTED_FROM};
use crate::steer::LIVE_MORE;
use crate::nearest::Least;
use crate::fulls::NONE_STAY;
use crate::meta::{self, BAND, ChildRef, MAX_KIDS, MAX_PAGES, MAX_PARENTS, MAX_TEX, NEAR, PICTURE, Record, SKY, TexRef, WHOLE};
use crate::pool::{Asset, Pool, State};
use crate::pos::{Box3, PITCH, V3, box_dist, dot, len, path_dist, sub};
use crate::runs::{self, Walk};
use crate::wheel::NONE;

/// A damaged loader reply must never be mistaken for a complete group.
/// Simulations can also answer without supplying any backing bytes.
enum Payload<'a> {
    Unmeasured,
    Pages(&'a [u8]),
    Tiles(usize),
}

/// Counting the tiles that would be wanted, as far as it has got: the next group, the blocks it has met, and their tiles.
#[derive(Default)]
pub(crate) struct Count {
    next: usize,
    known: std::collections::HashSet<u64>,
    pub(crate) sum: u32,
}

impl Count {
    pub(crate) fn with_room(blocks: usize) -> Count {
        Count { known: std::collections::HashSet::with_capacity(blocks), ..Count::default() }
    }

    /// From the start again, in the room it has.
    pub(crate) fn anew(mut self) -> Count {
        self.known.clear();
        Count { next: 0, known: self.known, sum: 0 }
    }
}

/// Marks a texture block among page groups.
pub(crate) const TILE: u32 = 1 << 31;
/// Shapes come before sharpness when both are due at once.
const TILE_WAITS: f64 = 0.1;
/// How long to ignore something that nothing but a wake-up can change.
const LONG: f32 = 4096.0;
/// Whoever stands inside something is 0 m from it, and would want all its textures at their sharpest, however little of their distances
/// they keep. In a city groups at 0 m ask for 9,000 of the 9,400 tiles that it needs at the least, and three quarters are whole pictures of
/// 2,048 texels and more that are meant for kilometres. So where textures give way, the sharpest steps go for everybody, and the next coarser
/// one stands in: at half of the distances what is seen within 30 m, at a quarter within 150, at the least within 40 km.
const CLOSE: f32 = 10.0;
/// `Config::sharp_fine` holds as long as textures keep so much of their distances. With less the store is far too small, and all give way alike.
const FINE_UNTIL: f32 = 0.125;
/// A block of so many tiles is one of the large steps of a picture, 262,144 bytes.
const COSTLY: u32 = 16;

/// Is this sharpness, seen within `reach` metres, more than anybody gets where textures keep `blur` of their distances?
/// The last one of a texture is seen at any distance, and is never too sharp.
pub(crate) fn is_too_sharp(reach: f32, blur: f32) -> bool {
    reach < CLOSE * ((blur * blur).recip() - 1.0)
}
/// See [`Brain::sharp_to`], for a block of so many `tiles`. `fine`: `Config::sharp_fine`.
fn sharp_to(reach: f32, tiles: u32, blur: f32, fine: f32) -> f32 {
    let fine = if blur >= FINE_UNTIL { fine } else { 0.0 };
    let stays = fine > 0.0 && (reach < fine || tiles < COSTLY);
    if is_too_sharp(reach, blur) && !stays { 0.0 } else { (reach * blur).max(reach.min(fine)) }
}
/// A finer group so many metres further off than it could matter isn't looked at more closely.
const FAR_OFF: f32 = 30.0;
/// Nothing counts as nearer to the eye than this, in metres.
const AT_LEAST: f32 = 1.5;
/// So many pixels wrong all round is what a sudden turn may show for a moment. What is needed for
/// that, the ladder, comes before all else, wherever the camera looks.
pub(crate) const LADDER_PX: f32 = 27.0;
/// The order of loading. Within each, what is most pixels wrong comes first, or what is needed
/// soonest. Whatever is needed only later, and isn't the ladder, comes last.
const LADDER: f64 = -4.0 * STEP;
/// After a jump the coarse sky that one stands under, before all shapes: without it one sees the sky of the zone one came from, and
/// haze that reads it is wrong too. It is little.
const SKY_HERE: f64 = -6.0 * STEP;
/// Where detail grows after a jump, the ladder at one's feet, before that of the hills: until it is there nobody goes on. It is
/// little. In a zone that is too large the whole ladder takes half a minute.
const LADDER_HERE: f64 = -5.0 * STEP;
const HERE_M: f32 = 30.0;
const IN_VIEW: f64 = -3.0 * STEP;
/// Behind a still picture all wait for the ladder within so many metres on all sides: `Brain::stands_near`. So there what is behind one comes
/// with what is in view, or finer things in view overtake it for ever.
pub const STREET_M: f32 = 100.0;
/// The ladder outside the first picture, until that is good enough to fly, and with `Config::copies_stay` always.
const LADDER_LATER: f64 = -2.5 * STEP;
const LADDER_SOON: f64 = -2.0 * STEP;
const BEHIND: f64 = -STEP;
/// More than there can be doublings of a pixel, or seconds to wait.
const STEP: f64 = 32.0;
/// How much a missing texture counts for beside a shape: a coarser mip is there already.
pub(crate) const BLUR_COUNTS: f32 = 0.125;
/// How much a missing sky counts for, in pixels: its coarse textures, and the sharper ones.
const SKY_PX: [f32; 2] = [16.0, 4.0];
/// How much a zone's whole picture counts for, in pixels, while one stands in that zone: as long as a tile of it is missing, no
/// lamp there lights anything. So it comes right after the ladder, before all that is only finer.
const LAMPS_PX: f32 = 64.0;
/// Between the reaches of the two in `real.rs`: 844 m the coarse ones, 581 m the sharper ones.
const SKY_SHARP: f32 = 1.25 * PITCH;
/// In flight nobody waits for a good picture: the sharper ones come for the zone one is in, and for the one that is this many
/// seconds ahead, but at most one zone. Faster than this they'd need the whole line, and nobody has time to look at a sky.
const SKY_SOON_S: f32 = 6.0;
const SKY_FLIES: std::ops::RangeInclusive<f32> = 10.0..=150.0;
/// Then a sky counts for so many pixels: after what one flies over, before what is only finer.
const SKY_FLOWN_PX: f32 = 64.0;
/// A sky goes over into the next one within 31 m of the border.
const SKY_EDGE: f32 = 40.0;
/// The coarse ones come this far ahead once the picture is good: in the 5 x 5 cells round the camera. Until then only
/// in the 3 x 3, as `reach` says.
const SKY_AHEAD: f32 = 2.5 * PITCH;
/// The bit of `Brain::read_only` for what a shader of the zone's own reads no further off than it draws.
pub(crate) const READ_BY_OWN: u8 = 2;
/// Marks, in `TexRef::tiles`, what nothing else reads. Set here when a group arrives, never in a file. The bits before it are in
/// `meta.rs`, which decides the number of all tables: there it would make every table anew.
pub(crate) const OWN: u32 = 1 << 19;
/// The bit of `Brain::read_only` for what is written on signs: cut out by a picture, with one side, and nothing but its own look knows what it
/// says. In a very large zone they keep that look as far as `LIVE_AT`, however near all others lose it: see `Brain::live_of`.
const READ_ON_SIGNS: u8 = 128;
/// See `Brain::keeps_look`.
const FEW_COPIES: f32 = 9.0;
/// The bit of `Brain::read_only` for a sky so sharp that only whoever is under it sees that, and the mark for it. From next door it
/// shows in mirrors alone. In flight all sharper skies come as late as that, and else these do where not all tiles fit:
/// `Brain::tight`.
const SEEN_UNDER_IT: u8 = 64;
const UNDER: u32 = 1 << 20;
/// On the way the textures of zones' own shaders come so many times as far ahead as near pages.
pub(crate) const OWN_SOONER: f32 = 5.0;
/// Above the first of these speeds, in metres a second, one flies fast, until one is slower than the second.
pub(crate) const FAST: [f32; 2] = [40.0, 30.0];
/// Where room is tight and nobody flies fast, all textures come so much of their lead ahead, up to 15 m/s and from 30 on. That is
/// reckoned for top speed, 100 m near the ground: a quarter of it is two seconds at 12 m/s, and at 30 m/s half of it is as much.
pub(crate) const TIGHT_LEAD: [f32; 2] = [0.25, 0.5];
/// Those of zones' own shaders at least so much of it: with a quarter they come late more often, and with 0.375 the fullest place
/// there is asks for more than the room on arrival.
const OWN_LEAD: f32 = 0.3;
/// Something lost that is asked for again is refused within so many seconds, if it is still lost.
const REFUSED_S: f64 = 1.0;
/// So many frames after there was no room to ask for near pages, nobody waits for any.
const NO_ROOM_FOR: u32 = 60;
/// The first picture is there once nothing in view is this many pixels off.
const OPEN_PX: f32 = 4.0;

/// Seconds within which only this machine itself answers, and seconds of work that may then wait.
const NEAR_LINE_S: f32 = 0.02;
const NEAR_QUEUE_S: f32 = 0.2;

/// How much to have on its way at once. More than the line needs to stay busy only makes a queue,
/// and what turns out to be urgent then waits behind all of it. So this measures how much comes in
/// and how long the quickest answers take, and leaves room for that and a little more.
#[derive(Clone, Copy, Debug)]
pub(crate) struct Line {
    /// Pages a second.
    rate: f32,
    /// The shortest time from asking to copying, in this stretch and the one before.
    quickest: [f32; 2],
    turned_at: f64,
    came: u32,
    since: f64,
    /// Something had to wait for lack of room. Without that, a low rate says nothing.
    pressed: bool,
}

impl Default for Line {
    fn default() -> Self {
        Self { rate: 0.0, quickest: [f32::MAX; 2], turned_at: 0.0, came: 0, since: 0.0, pressed: false }
    }
}

impl Line {
    const LEAST: f32 = 128.0;

    fn copied(&mut self, pages: u32, delay: f32) {
        self.came += pages;
        self.quickest[0] = self.quickest[0].min(delay);
    }

    /// `queue_s`: seconds of work that may wait in the line.
    /// `line`: what the page says must be under way to keep the line busy, in pages. It still counts when
    /// the quickest answers come from the disk.
    /// `frame_s`: an answer is only seen at the next frame.
    fn room(&mut self, now: f64, queue_s: f32, line: f32, frame_s: f32) -> u32 {
        let over = (now - self.since) as f32;
        if over >= 0.1 {
            let rate = self.came as f32 / over;
            self.rate = if rate > self.rate { rate } else if self.pressed { self.rate + (rate - self.rate) * 0.3 } else { self.rate };
            (self.came, self.since, self.pressed) = (0, now, false);
        }
        if now - self.turned_at > 4.0 {
            (self.quickest, self.turned_at) = ([f32::MAX, self.quickest[0]], now);
        }
        let quickest = self.quickest[0].min(self.quickest[1]).min(1.0);
        // This machine's own disk answers so soon that the work itself is most of the wait, and the quickest
        // answer says little of that. With too little asked for, the loaders stand idle between frames, and
        // the rate follows down to what was asked for.
        let queue_s = if quickest < NEAR_LINE_S + 2.0 * frame_s { queue_s.max(NEAR_QUEUE_S) } else { queue_s };
        (self.rate * (quickest + frame_s + queue_s) * 1.5).max(Self::LEAST).max(line) as u32
    }
}

impl Brain {
    pub(crate) fn pool(&self, h: u32) -> &Pool {
        if h & TILE == 0 { &self.pages } else { &self.tiles }
    }
    fn pool_mut(&mut self, h: u32) -> &mut Pool {
        if h & TILE == 0 { &mut self.pages } else { &mut self.tiles }
    }
    pub(crate) fn asset(&self, h: u32) -> &Asset {
        &self.pool(h).assets[(h & !TILE) as usize]
    }
    pub(crate) fn asset_mut(&mut self, h: u32) -> &mut Asset {
        &mut self.pool_mut(h).assets[(h & !TILE) as usize]
    }
    /// Near pages live in the page pool but load like texture tiles.
    fn is_near(&self, h: u32) -> bool {
        h & TILE == 0 && self.asset(h).key as u32 & NEAR != 0
    }
    pub(crate) fn is_shape(&self, h: u32) -> bool {
        h & TILE == 0 && !self.is_near(h)
    }
    /// The near pages that a loaded group should have: their place in its list, and what the list says.
    pub(crate) fn near_ref(&self, asset: u32) -> Option<(u32, TexRef)> {
        let a = &self.pages.assets[asset as usize];
        let mut at = Walk::from(a.tex);
        let count = if a.has_record { usize::from(a.tex_n) } else { 0 };
        (0..count).map(|i| (i as u32, self.tex_lists.next_block(&mut at))).find(|(_, t)| t.is_near())
    }
    /// Is the group drawn at `d` metres by its zone's own shader without its near pages? Then the painted look
    /// has to do. Not where finer groups have taken the place of all of it.
    pub(crate) fn lacks_near(&self, n: &Node, d: f32) -> bool {
        self.drawn_live(n, d)
            && self.pages.table.get(self.pages.assets[n.asset as usize].key ^ u64::from(NEAR)).is_none_or(|m| self.pages.assets[m as usize].state != State::Live)
    }
    /// Is it drawn at `d` metres by its zone's own shader, and does that need near pages?
    pub(crate) fn drawn_live(&self, n: &Node, d: f32) -> bool {
        n.is(ON) && !n.is(FIXED) && d <= self.live_of(n.asset, 0) && !self.replaced(n) && self.near_ref(n.asset).is_some()
    }
    /// `Brain::live` for this group: its look now, and up to where its near pages are loaded.
    pub(crate) fn live_of(&self, asset: u32, k: usize) -> f32 {
        let live = self.live[k];
        let a = &self.pages.assets[asset as usize];
        if a.far || a.signs && self.signs_far() { live.max(LIVE_AT * [1.0, LIVE_MORE][k]) } else { live }
    }
    /// Before the answer to this ticket: what keeps its zone's own look as far as `LIVE_AT`. `through`: smoke, spray and cones of light, which
    /// would be slabs in the painted one. `glows`: something large and solid whose light is finished. That was painted where the model lies, in the
    /// middle of its zone, so a train far out on its railway came out gold for green. What stands more often than `FEW_COPIES` is too much to keep.
    pub fn keeps_look(&mut self, ticket: u32, through: bool, glows: bool) {
        let t = self.tickets[ticket as usize % TICKETS];
        if !self.cfg.copies_stay || !t.open || t.asset & TILE != 0 || self.number(ticket % TICKETS as u32) != ticket {
            return;
        }
        let of = self.pages.assets[t.asset as usize].key;
        let far = through || glows && self.stands_about((of >> 32) as usize, of as u32 & !NEAR, FEW_COPIES);
        self.pages.assets[t.asset as usize].far = far;
    }
    /// Is this a zone so large that its signs are read from afar?
    pub fn signs_far(&self) -> bool {
        self.cfg.look_least > PAINTED_FROM
    }
    /// Is some of it in view that no finer group has taken the place of?
    pub(crate) fn bare_in_view(&self, n: &Node) -> bool {
        let a = &self.pages.assets[n.asset as usize];
        let mut at = a.kids;
        self.sees(n.cell, &n.bx) && (a.kids_n == 0 || (0..usize::from(a.kids_n)).any(|i| {
            let k = self.kid_lists.step(&mut at, i);
            n.kids_on >> i & 1 == 0 && self.sees(n.cell, &k.bounds())
        }))
    }
    /// Have finer groups taken the place of all of it?
    fn replaced(&self, n: &Node) -> bool {
        let kids = self.pages.assets[n.asset as usize].kids_n;
        kids > 0 && n.kids_on.count_ones() == u32::from(kids)
    }
    /// Does it lack near pages that may still come, `d` metres off? Also if they aren't loaded because the goal
    /// lies lower than what is shown: then this one isn't meant to come on either.
    pub(crate) fn waits_for_near(&self, n: &Node, d: f32) -> bool {
        let near = || self.pages.table.get(self.pages.assets[n.asset as usize].key ^ u64::from(NEAR)).map(|m| &self.pages.assets[m as usize]);
        self.near_ref(n.asset).is_some()
            && near().map_or(self.frame >= self.near_refused + NO_ROOM_FOR, |m| m.state != State::Live && !m.lost)
            // Without its zone's tables it is drawn in the painted look anyway.
            && self.looked_at(n) && d < loads_to(self.held_worn(n, false))
    }
    /// Near pages that nobody has asked for lately may still be there. Holds on to them, before room is made.
    pub(crate) fn keep_near(&mut self, id: u32) {
        let n = &self.nodes[id as usize];
        if let Some((i, t)) = self.near_ref(n.asset) && !n.tex_on.has(i as usize)
            && self.pages.table.get(self.pages.assets[n.asset as usize].key ^ u64::from(NEAR)).is_some() {
            self.use_tiles(id, i as usize, &t, true);
        }
    }
    /// Did its near pages come just now?
    pub(crate) fn near_came_last(&self, n: &Node) -> bool {
        !n.is(FIXED) && self.near_ref(n.asset).is_some()
            && self.pages.table.get(self.pages.assets[n.asset as usize].key ^ u64::from(NEAR)).is_some_and(|m| {
                let m = &self.pages.assets[m as usize];
                m.state == State::Live && self.now - m.sharp_from <= 2.0 * f64::from(self.dt) + 1.0e-6
            })
    }
    /// Is any coarser one drawn by its zone's own shader, with all that needs?
    pub(crate) fn parents_live(&self, n: &Node) -> bool {
        n.parents().iter().map(|p| &self.nodes[(p >> 5) as usize]).any(|p| {
            !p.is(FIXED) && self.near_ref(p.asset).is_some() && !self.lacks_near(p, 0.0)
        })
    }
    /// Have they, and is none of them on its way out? Its near pages have to be there before that is gone.
    fn stays_replaced(&self, n: &Node) -> bool {
        let a = &self.pages.assets[n.asset as usize];
        let mut at = a.kids;
        self.replaced(n) && (0..usize::from(a.kids_n)).all(|i| {
            let k = self.kid_lists.step(&mut at, i);
            self.by_key.get(key(n.cell, k.group)).is_some_and(|k| self.nodes[k as usize].w == 1.0)
        })
    }
    /// Says for the pages of a shape which near page each has now. `h` is the shape or its near pages, which
    /// just came or are about to go.
    fn pair(&mut self, h: u32, coming: bool) {
        let a = &self.pages.assets[h as usize];
        let is_near = a.key as u32 & NEAR != 0;
        let other = self.pages.table.get(a.key ^ u64::from(NEAR));
        let live = |x: Option<u32>| x.filter(|&x| self.pages.assets[x as usize].state == State::Live);
        let Some(shape) = live(if is_near { other } else { Some(h) }) else { return };
        let Some((_, t)) = self.near_ref(shape) else { return };
        let near = live(if is_near { coming.then_some(h) } else { other });
        let shape = self.pages.assets[shape as usize];
        let mut slots = near.map(|x| self.pages.assets[x as usize].slots.into_iter());
        for (i, &slot) in shape.slots[..usize::from(shape.n)].iter().enumerate() {
            if t.tiles >> (16 + i) & 1 == 1 {
                let near = slots.as_mut().and_then(Iterator::next).unwrap_or(NEAR_LACKS);
                self.near_changes.push(NearChange { slot, near: if is_near || coming { near } else { NO_SLOT }, far: shape.far });
            }
        }
        if is_near {
            let mut user = shape.users;
            while user != NONE {
                let n = &self.nodes[user as usize];
                if self.drawn_live(n, self.shown_at(n)) && self.bare_in_view(n) {
                    self.stats.near_flips += u32::from(n.pages);
                }
                user = n.same_next;
            }
            if coming {
                self.wake_users(shape.users);
            }
        }
    }
    /// Whoever waits to be drawn with something that came, or that won't come.
    fn wake_users(&mut self, mut user: u32) {
        while user != NONE {
            self.cut_due.push(user);
            user = self.nodes[user as usize].same_next;
        }
    }
    pub(crate) fn number(&self, ticket: u32) -> u32 {
        self.tickets[ticket as usize].serial * TICKETS as u32 + ticket
    }

    // ---- The answer to an `Ask` ----

    /// `None` means lost or damaged. It is asked for again after a pause; the coarser
    /// version stays on screen meanwhile. Answers to old tickets are ignored.
    pub fn arrived(&mut self, ticket: u32, record: Option<Record>) {
        self.arrived_with(ticket, record, &[]);
    }

    /// The same, with the group's coarser groups. With `Config::winners` they are needed: a group that
    /// is seen may lack one that nobody sees.
    pub fn arrived_with(&mut self, ticket: u32, record: Option<Record>, ups: &[ChildRef]) {
        self.receive(ticket, record, ups, Payload::Unmeasured);
    }

    /// One rounded KiB count per page. Only keep the answer bytes on success.
    pub fn arrived_sized(&mut self, ticket: u32, record: Option<Record>, ups: &[ChildRef], sizes: &[u8]) -> bool {
        self.receive(ticket, record, ups, Payload::Pages(sizes))
    }

    pub fn arrived_tiles(&mut self, ticket: u32, count: usize) -> bool {
        self.receive(ticket, Some(Record::default()), &[], Payload::Tiles(count))
    }

    fn receive(&mut self, ticket: u32, record: Option<Record>, ups: &[ChildRef], data: Payload<'_>) -> bool {
        let i = ticket % TICKETS as u32;
        let t = self.tickets[i as usize];
        if !t.open || self.number(i) != ticket || self.asset(t.asset).state != State::Sent {
            return false;
        }
        let h = t.asset;
        let expected = usize::from(self.asset(h).n);
        // Check the entire answer before storing child lists or refunding blocks.
        let record = record.filter(|_| match data {
            Payload::Unmeasured => true,
            Payload::Tiles(n) => h & TILE != 0 && n == expected,
            Payload::Pages(s) => h & TILE == 0 && s.len() == expected
                && s.iter().all(|&n| (1..=crate::blocks::FULL as u8).contains(&n)),
        });
        let content = (self.asset(h).key >> 32) as usize;
        let mut read = [TexRef::default(); MAX_TEX];
        let written = |t: &TexRef| {
            let tiles = t.block as usize..t.block as usize + t.count() as usize;
            !t.is_near() && self.reads.get(content).and_then(|r| r.get(tiles)).is_some_and(|r| r.iter().any(|&why| why & READ_ON_SIGNS != 0))
        };
        let signs = record.is_some_and(|r| r.tex.iter().any(written));
        let record = record.map(|r| Record { tex: self.only_read(content, r.tex, &mut read), ..r });
        let Some((kids, tex, ups, [kids_n, tex_n, ups_n])) = record.and_then(|r| self.store_record(&r, if self.winners.on { ups } else { &[] })) else {
            self.stats.retries += 1;
            self.ask_again(h);
            self.asset_mut(h).lost = true;
            if self.is_near(h) && let Some(shape) = self.pages.table.get(self.asset(h).key ^ u64::from(NEAR)) {
                self.wake_users(self.pages.assets[shape as usize].users);
            }
            return false;
        };
        if let Payload::Pages(sizes) = data && let Some(b) = &mut self.pages.slots.blocks {
            b.sizes(i as usize, sizes);
        }
        let of = self.asset(h).key;
        if h & TILE == 0 {
            self.learns_staying((of >> 32) as usize, of as u32, kids, kids_n);
        }
        let at = self.held.len() as u32;
        let a = self.asset_mut(h);
        a.lost = false;
        a.state = State::Held;
        a.has_record = true;
        a.signs = signs;
        (a.kids, a.tex, a.kids_n, a.tex_n) = (kids, tex, kids_n, tex_n);
        (a.ups, a.ups_n) = (ups, ups_n);
        a.list_at = at;
        let mut user = a.users;
        self.held.push(h);
        // What it leads to can be asked for before it is even on the GPU.
        while user != NONE {
            self.want_due.push(user);
            user = self.nodes[user as usize].same_next;
        }
        true
    }

    /// Those of a group's textures that anything reads: see `Brain::read_only`. What only shaders of the zone's own read is marked.
    fn only_read<'a>(&self, content: usize, all: &'a [TexRef], room: &'a mut [TexRef; MAX_TEX]) -> &'a [TexRef] {
        let Some(reads) = self.reads.get(content).filter(|r| !r.is_empty() && all.len() <= MAX_TEX) else { return all };
        let read = |t: &TexRef| {
            let tiles = t.block as usize..t.block as usize + t.count() as usize;
            // What nobody knows is loaded.
            reads.get(tiles).is_none_or(|r| r.iter().any(|&why| why != 0))
        };
        let own = |t: &TexRef| {
            let tiles = t.block as usize..t.block as usize + t.count() as usize;
            t.tiles & (SKY | PICTURE | WHOLE) == 0 && reads.get(tiles).is_some_and(|r| r.iter().all(|&why| why & !READ_BY_OWN == 0))
        };
        let under = |t: &TexRef| {
            let tiles = t.block as usize..t.block as usize + t.count() as usize;
            t.tiles & (SKY | WHOLE) == SKY && reads.get(tiles).is_some_and(|r| r.iter().all(|&why| why & SEEN_UNDER_IT != 0))
        };
        let mut n = 0;
        for t in all.iter().filter(|t| t.is_near() || read(t)) {
            let mark = if t.is_near() { 0 } else if own(t) { OWN } else if under(t) { UNDER } else { 0 };
            room[n] = TexRef { tiles: t.tiles | mark, ..*t };
            n += 1;
        }
        &room[..n]
    }

    fn store_record(&mut self, r: &Record, ups: &[ChildRef]) -> Option<(u32, u32, u32, [u8; 3])> {
        // Refuse anything that would break the cut later, whatever the file says.
        let good_kid = |k: &ChildRef| {
            (1..=MAX_PAGES).contains(&usize::from(k.pages))
                && (1..=MAX_PARENTS).contains(&usize::from(k.parents))
                && k.error.is_finite()
                && k.error >= 0.0
                && (0..3).all(|i| k.bounds[i] <= k.bounds[i + 3])
        };
        let good_tex = |t: &TexRef| (1..=MAX_PAGES as u32).contains(&t.count()) && t.reach.is_finite();
        if r.kids.len() > MAX_KIDS || r.tex.len() > MAX_TEX || ups.len() > MAX_PARENTS || !r.kids.iter().chain(ups).all(good_kid) || !r.tex.iter().all(good_tex) {
            return None;
        }
        let kids = self.kid_lists.store(r.kids)?;
        self.runs.clear();
        r.tex.iter().for_each(|t| runs::add(&mut self.runs, 0, t));
        let Some(tex) = self.tex_lists.store(&self.runs) else {
            self.kid_lists.drop_list(kids);
            return None;
        };
        let Some(up) = self.kid_lists.store(ups) else {
            self.kid_lists.drop_list(kids);
            self.tex_lists.drop_list(tex);
            return None;
        };
        Some((kids, tex, up, [r.kids.len() as u8, r.tex.len() as u8, ups.len() as u8]))
    }

    fn ask_again(&mut self, h: u32) {
        self.close_ticket(h);
        let (now, at) = (self.now, self.queued.len() as u32);
        let a = self.asset_mut(h);
        a.tries = (a.tries + 1).min(6);
        a.not_before = now + 0.125 * f64::from(1u32 << a.tries);
        a.state = State::Queued;
        a.list_at = at;
        self.queued.push(h);
    }

    /// What was refused for this kind may come now: it is asked for again without a pause.
    pub fn may_come(&mut self, content: u32) {
        for i in 0..self.queued.len() {
            let a = self.asset_mut(self.queued[i]);
            if (a.key >> 32) as u32 == content {
                (a.tries, a.not_before) = (0, 0.0);
            }
        }
    }

    fn close_ticket(&mut self, h: u32) {
        let a = *self.asset(h);
        if h & TILE == 0 && let Some(b) = &mut self.pages.slots.blocks {
            b.close(a.ticket as usize);
        }
        self.pool_mut(h).promised -= a.places() - a.placed();
        self.ring_used -= u32::from(a.n);
        self.tickets[a.ticket as usize].open = false;
        self.free_tickets.push(a.ticket);
        self.asset_mut(h).ticket = NONE;
    }

    // ---- What is wanted ----

    /// The leads of pages and of textures in metres, when one distance holds in every direction: nobody looks
    /// along a path, all have seats, and no card says what it saw. They stay the same during a pass.
    pub(crate) fn round_leads(&self) -> Option<[f32; 2]> {
        let card = self.winners.on && !self.winners.by_view;
        if card || !self.seats.unlimited || self.cfg.lead_mul != 1.0 || self.path != [0.0; 3] {
            return None;
        }
        let leads = [self.cfg.lead_s, self.cfg.tile_lead_s].map(|s| s * self.stats.margin * self.pace);
        (leads[0] >= 0.0 && leads[1] >= 0.0).then_some(leads)
    }

    /// What `wanted` says then. The clamps and the order of the sums are the same, so the last bit is too.
    #[inline]
    fn round_wanted(&self, [d, until]: [f32; 2], [reach, cap]: [f32; 2], lead: f32, [have, seen]: [bool; 2]) -> (bool, f32) {
        let reach = self.loads_from([reach, cap], seen).min(f32::MAX);
        let lead = if seen { lead } else { lead.min(reach) };
        let keep = self.keeps(reach, have);
        let gap = (d - ((reach + lead).min(f32::MAX) + keep)).max(until - lead - keep);
        (gap <= 0.0, gap.abs())
    }

    /// Distance to the eye and to the lead path. A group and its textures
    /// share both. With no look-ahead the eye is the entire path.
    #[inline]
    fn distances(&self, at: V3, bx: &Box3, least: f32, eye: f32) -> [f32; 2] {
        let d = eye.max(least);
        if self.path == [0.0; 3] { return [d, d]; }
        [d, path_dist(at, self.path, bx).0.max(least - len(self.path))]
    }

    /// Is something with this box and reach worth having, and how far can the camera (or
    /// the end of its path) move before the answer could change?
    /// `held` is as far as it may be drawn for want of seats. It is no nearer than `least`. `until`: see [`crate::nearest::Least`].
    #[inline]
    fn wanted(&self, ([eye, path], until): ([f32; 2], f32), [reach, cap, held]: [f32; 3], lead_s: f32, [have, seen]: [bool; 2]) -> (bool, f32) {
        let held = loads_to(held);
        let mut lead = lead_s * self.stats.margin * self.pace;
        let reach = self.loads_from([reach, cap], seen).min(held);
        if !seen {
            lead = lead.min(reach);
        }
        let keep = self.keeps(reach, have);
        let all_round = eye - ((reach * self.cfg.lead_mul + lead).min(held) + keep);
        let on_path = path - (reach + keep);
        let gap = all_round.min(on_path).max(until - lead.max(len(self.path)) - keep);
        (gap <= 0.0, gap.abs())
    }

    /// The same for the near pages of a group. They count where some of it is drawn by its zone's own
    /// shaders: within `live`, and not where finer groups stand in for all of it. `bare` comes from
    /// [`TexRef::near`]. They stay all round, because without them a surface looks wrong, not coarse.
    fn near_wanted(&self, at: V3, n: &Node, bare: f32, have: bool) -> (bool, f32) {
        if !self.looked_at(n) {
            return (false, LONG); // winning a pixel wakes it
        }
        let seen = !n.is(UNSEEN) || !self.winners.by_view;
        let on = n.is(ON);
        // What is drawn needs them, whatever it is held for.
        let own = if on { f32::MAX } else { self.loads_from([n.reach, n.cap], seen).min(loads_to(self.held_worn(n, false))) };
        let live = self.live_of(n.asset, 1);
        let (shown, lead) = (self.shown_at(n), self.live_lead);
        // The last group of a model comes on by how far its batches are, and what hangs from it waits. By its nearest copy it may
        // be out of reach, and yet that copy lies within `live`: then it waits for these pages, so somebody has to ask for them.
        let counts = if on || self.cfg.sabotage == Sabotage::OnlyItsCopyAsks { shown } else { box_dist(at, &n.bx).max(self.nearest(at, n.cell, n.group, false).near) };
        let gap = (shown - live).max(counts - own) - lead - self.keeps(0.0, have);
        let (want, slack) = (gap <= 0.0, gap.abs());
        if bare <= 0.0 || !self.stays_replaced(n) {
            return (want, slack); // a finer group that comes or goes wakes it
        }
        let cap = if n.cap >= NO_CAP { NO_CAP } else if n.cap < 0.0 { n.reach * 0.98 } else { n.cap * 0.98 };
        let true_finer = (bare * self.reach).min(n.reach * BAND);
        let finer = self.soften(&self.soft_least, true_finer, cap);
        let finer = if seen { finer } else { finer.min(true_finer * self.winners.fade) };
        if finer > live + lead {
            return (false, LONG); // a change of detail wakes it
        }
        // Its furthest corner, and how much nearer than those reaches it is.
        let far = len(std::array::from_fn(|k| (at[k] - n.bx[k]).abs().max((at[k] - n.bx[k + 3]).abs())));
        let keep = self.keeps(0.0, have);
        let inside = finer - far - lead - keep;
        if inside > 0.0 { (false, inside) } else { (want, slack.min(-inside)) }
    }

    /// `leads`: from `round_leads`.
    pub(crate) fn check_want(&mut self, id: u32, leads: Option<[f32; 2]>) {
        let n = self.nodes[id as usize];
        if !n.is(USED) || id < self.supers {
            return;
        }
        self.nodes[id as usize].cap = self.cap_of(&n);
        let n = self.nodes[id as usize];
        self.gaps.begin(id);
        let mut slack = LONG;
        if n.is(FIXED) {
            let b = (id - self.supers) as usize;
            for bit in 0..self.members[b].len() {
                let cell = self.members[b][bit];
                let top = self.zones[self.places[cell as usize].content as usize].top;
                if n.kids >> bit & 1 == 0 && top.pages > 0 {
                    slack = slack.min(self.consider(id, bit as u32, cell, self.local(cell), &top, false));
                }
            }
            self.want_wheel.sleep(id, slack.min(self.seats.nap(Needing::File)));
            self.gaps.sleep(id);
            return;
        }
        let at = self.local(n.cell);
        let seen = self.is_seen(id);
        if n.is(UNSEEN) == seen {
            self.nodes[id as usize].flags ^= UNSEEN;
            self.cut_due.push(id);
        }
        let least = self.nearest(at, n.cell, n.group, false);
        let eye = box_dist(at, &n.bx);
        let distances = if leads.is_some() { [eye.max(least.near); 2] } else { self.distances(at, &n.bx, least.near, eye) };
        let (want, s) = match leads {
            Some([page, _]) => self.round_wanted([distances[0], least.until], [n.reach, n.cap], page, [true, seen]),
            None => self.wanted((distances, least.until), [n.reach, n.cap, self.held(&n)], self.cfg.lead_s, [true, seen]),
        };
        let gone = !want && leads.is_none() && self.lets_go(id);
        let n = self.nodes[id as usize];
        if want {
            slack = slack.min(s);
        } else if n.kids == 0 && !n.is(ON) {
            self.remove(id);
            return;
        } // else losing its last finer group, or turning off, wakes it
        if self.winners.on && want && seen {
            self.call(id);
        }
        if want {
            self.claim(n.asset, id, n.reach);
        }
        let sure = self.sure(&n);
        // What hangs on a zone's top group, plants and skies, can't do without.
        let top = self.zones[self.places[n.cell as usize].content as usize].top.group;
        let sharp = if n.group == top { 1.0 } else { self.stats.sharp * self.line_share };
        let a = &self.pages.assets[n.asset as usize];
        if a.has_record {
            let (mut kid, kids_n, mut tex, tex_n) = (a.kids, usize::from(a.kids_n), Walk::from(a.tex), usize::from(a.tex_n));
            self.kids_looked += (kids_n + tex_n) as u32;
            let mut pending = !n.kids & u32::MAX.checked_shr(32 - kids_n as u32).unwrap_or(0);
            if gone || !want && self.cfg.copies_stay && n.cap < 0.0 {
                pending = 0; // it only waits to go
            }
            let mut chunk = 0;
            while pending != 0 {
                let bit = pending.trailing_zeros();
                pending &= pending - 1;
                let k = self.kid_lists.forward(&mut kid, &mut chunk, bit);
                slack = match leads {
                    Some([page, _]) => self.consider_round([id, bit, n.cell], at, &k, page, slack),
                    None => slack.min(self.consider(id, bit, n.cell, at, &k, sure)),
                };
            }
            for i in 0..tex_n {
                let t = self.tex_lists.next_block(&mut tex);
                let have = n.tex_on.has(i);
                // Nothing needs a texture before the group that wears it is drawn.
                let (want, s) = if t.is_near() {
                    self.near_wanted(at, &n, t.reach, have)
                } else {
                    self.tiles_wanted(&n, &t, at, (distances, least.until), leads, (sharp, self.tight), [have, seen])
                };
                if want != have {
                    self.use_tiles(id, i, &t, want);
                } else if want {
                    self.claim_tex(id, &t);
                }
                slack = slack.min(if want != have { 1.0 } else { s });
            }
        }
        // The finer groups may be copies.
        slack = slack.min(self.seats.nap(Needing::Tables)).min(self.seats.nap(Needing::Models));
        if n.is(WAITED) && !n.is(ON) && self.near_ref(n.asset).is_some() && !self.waits_for_near(&n, self.shown_at(&n)) {
            self.cut_due.push(id); // there is no room for its near pages, or they won't come
        }
        self.want_wheel.sleep(id, slack);
        self.gaps.sleep(id);
    }

    /// Up to how many metres off this block of tiles is asked for, where textures keep `blur` of their distances. 0: nowhere.
    /// With `Config::sharp_fine` only the costly blocks of what is made for far off go, one step of each picture, and what is made for right
    /// before one's eyes stays whole. The groups of a city are as wide as the city, so how near they are says nothing.
    #[inline]
    pub(crate) fn sharp_to(&self, t: &TexRef, blur: f32) -> f32 {
        sharp_to(t.reach, t.count(), blur, self.cfg.sharp_fine)
    }

    /// Is this block of a group's tiles worth having, where textures keep `sharp` of their distances and room is `tight`,
    /// and how far can the camera move before that could change?
    #[allow(clippy::too_many_arguments)]
    #[inline]
    fn tiles_wanted(&self, n: &Node, t: &TexRef, at: V3, (distances, until): ([f32; 2], f32), leads: Option<[f32; 2]>, (sharp, tight): (f32, bool), [have, seen]: [bool; 2]) -> (bool, f32) {
        if t.tiles & SKY != 0 {
            let more = self.cfg.tile_lead_s * self.speed + if have { 10.0 } else { 0.0 };
            // The sharper ones wait until the picture is that good, and so do those of zones further off.
            // But nobody stands in the dark for that long: lamps wait only next door.
            let here = t.tiles & WHOLE != 0 && at[0].abs().max(at[2].abs()) <= PITCH * 0.5 && self.cfg.sabotage != Sabotage::LampsWait;
            let good = have || here || self.wanted_px() < SKY_PX[1];
            let is_coarse = t.reach > SKY_SHARP;
            let reach = if is_coarse && good { SKY_AHEAD } else { t.reach };
            let gap = at[0].abs().max(at[2].abs()) - reach - more;
            let flies = SKY_FLIES.contains(&self.speed);
            let late = tight && t.tiles & UNDER != 0 && self.speed <= *SKY_FLIES.end();
            return if is_coarse || good && !flies && !late {
                (gap <= 0.0, gap.abs())
            } else if flies || good {
                let gap = self.sky_ahead(at) - SKY_EDGE - if have { 60.0 } else { 0.0 };
                // A turn moves what is ahead by more than the camera.
                (gap <= 0.0, gap.abs().min(30.0))
            } else {
                (false, 30.0)
            };
        }
        // By the plain product where nothing is kept: two roundings more would say something else now and then.
        let plain = self.cfg.sharp_fine <= 0.0;
        let kept = if plain { t.reach * sharp } else { self.sharp_to(t, sharp / self.line_share) * self.line_share };
        if if plain { is_too_sharp(t.reach, sharp / self.line_share) } else { kept <= 0.0 } {
            return (false, LONG); // another blur wakes it
        }
        let reach = kept.min(n.reach);
        // Where a zone's own shader draws, what is late is missing.
        let own = t.tiles & OWN != 0;
        let lead = if !tight { 1.0 } else if own { self.tight_lead.max(OWN_LEAD) } else { self.tight_lead };
        let (want, s) = match leads {
            Some([_, tile]) => self.round_wanted([distances[0], until], [reach, n.cap], tile * lead, [have, seen]),
            None => self.wanted((distances, until), [reach, n.cap, self.held_worn(n, t.tiles & PICTURE != 0)], self.cfg.tile_lead_s * lead, [have, seen]),
        };
        if !want || !own {
            return (want, s);
        }
        // Those shaders draw no further off than `live`, and only with their near pages. So it comes when those do, and on the
        // way some seconds earlier: pages go first in the line, and a whole zone's come at once.
        let lead = OWN_SOONER * self.live_lead - (OWN_SOONER - 1.0) * NEAR_SPARE;
        let live = self.live[1] / if tight { LIVE_MORE } else { 1.0 };
        let gap = self.shown_at(n) - live - lead - self.keeps(0.0, have);
        (gap <= 0.0, s.min(gap.abs()))
    }

    /// How many tiles all that is here now would need if textures kept `sharp` of their distances and room was `tight`.
    /// It goes over all groups, so only tools and tests ask for it at once.
    pub(crate) fn tiles_at(&self, sharp: f32, tight: bool) -> u32 {
        let mut c = Count::default();
        self.count_on(&mut c, (sharp, tight, false), [usize::MAX; 2]);
        c.sum
    }

    /// Goes on with that count, over the next `most` groups and until there are more than `room`, for `held` as if all were held
    /// already. True: it is through.
    pub(crate) fn count_on(&self, c: &mut Count, (sharp, tight, held): (f32, bool, bool), [most, room]: [usize; 2]) -> bool {
        let leads = self.round_leads();
        let from = c.next.max(self.supers as usize).min(self.nodes.len());
        c.next = from.saturating_add(most).min(self.nodes.len());
        for (id, n) in self.nodes.iter().enumerate().take(c.next).skip(from).filter(|(_, n)| n.is(USED) && !n.is(FIXED)) {
            let a = &self.pages.assets[n.asset as usize];
            if !a.has_record || a.tex_n == 0 {
                continue;
            }
            let content = self.places[n.cell as usize].content;
            let sharp = if n.group == self.zones[content as usize].top.group { 1.0 } else { sharp * self.line_share };
            let (at, seen) = (self.local(n.cell), self.is_seen(id as u32));
            let least = self.nearest(at, n.cell, n.group, false);
            let eye = box_dist(at, &n.bx);
            let distances = if leads.is_some() { [eye.max(least.near); 2] } else { self.distances(at, &n.bx, least.near, eye) };
            let mut tex = Walk::from(a.tex);
            for i in 0..usize::from(a.tex_n) {
                let t = self.tex_lists.next_block(&mut tex);
                if t.is_near() || t.tiles & WHOLE != 0 {
                    continue;
                }
                let it = key(content, t.block);
                if !c.known.contains(&it) && self.tiles_wanted(n, &t, at, (distances, least.until), leads, (sharp, tight), [held || n.tex_on.has(i), seen]).0 {
                    c.known.insert(it);
                    c.sum += t.count();
                    if c.sum as usize > room {
                        return false;
                    }
                }
            }
        }
        c.next == self.nodes.len()
    }

    /// How many metres one is from the zone whose middle is at `-at`, or will be in the next seconds of this flight.
    fn sky_ahead(&self, at: V3) -> f32 {
        let ahead = if SKY_FLIES.contains(&self.speed) { SKY_SOON_S.min(PITCH / self.speed) } else { 0.0 };
        let to = |s: f32| (at[0] + self.vel[0] * s).abs().max((at[2] + self.vel[2] * s).abs()) - PITCH * 0.5;
        (0..=4).map(|k| to(ahead * k as f32 * 0.25)).fold(f32::MAX, f32::min)
    }

    /// Does this group place copies that keep their distance whatever the detail? See `STAYS`.
    #[inline]
    pub(crate) fn stays(&self, cell: u32, group: u32) -> bool {
        self.cfg.copies_stay && self.stays_across(cell, group) > 0.0
    }
    #[inline]
    fn stays_across(&self, cell: u32, group: u32) -> f32 {
        self.staying[self.places[cell as usize].content as usize].get(group as usize).copied().unwrap_or(0.0)
    }

    /// Are all copies of this last shape smaller than `Config::big`?
    pub(crate) fn is_small(&self, cell: u32, group: u32) -> bool {
        let across = self.stays_across(cell, group);
        across > 0.0 && across < self.cfg.big
    }

    /// The cap of a model's coarsest form, which hangs from the land with this reach. From it hang the batches of its copies, and without
    /// it none of them could be shown. As long as nobody knows them they count as big ones.
    #[inline]
    fn coarsest(&self, cell: u32, group: u32, above: f32) -> f32 {
        match self.stays_across(cell, group) {
            NONE_STAY => above * 0.98,
            across if across > 0.0 && across < self.cfg.big => COARSEST_SMALL,
            _ => COARSEST,
        }
    }

    /// The record of a coarsest form says which batches hang from it. That stays known when it goes.
    fn learns_staying(&mut self, content: usize, group: u32, kids: u32, kids_n: u8) {
        if !self.cfg.copies_stay || self.costs.get(content).and_then(|c| c.groups.get(group as usize)).is_none_or(|g| g.model == 0) {
            return;
        }
        let (mut kid, mut most, mut any) = (kids, 0.0f32, false);
        for bit in 0..usize::from(kids_n) {
            let k = self.kid_lists.step(&mut kid, bit);
            if k.tier & (meta::MODEL | meta::COPIES) == meta::COPIES {
                any = true;
                most = most.max(self.staying[content].get(k.group as usize).copied().unwrap_or(0.0));
            }
        }
        let own = if most > 0.0 { self.across(content, group) } else { None };
        if any && let Some(s) = self.staying[content].get_mut(group as usize) {
            // A cup that stands in one batch with a hall is still a cup.
            *s = if most > 0.0 { own.map_or(most, |o| o.min(most)) } else { NONE_STAY };
        }
    }

    /// The cap of a node. A batch that was asked for before anybody knew what it places gets to know later that it stays.
    #[inline]
    pub(crate) fn cap_of(&self, n: &Node) -> f32 {
        if n.cap == NO_CAP && n.is(COPIES) && self.stays(n.cell, n.group) {
            if self.stays_across(n.cell, n.group) < self.cfg.big { STAYS_SMALL } else { STAYS }
        } else if n.cap < 0.0 {
            self.coarsest(n.cell, n.group, n.reach)
        } else {
            n.cap
        }
    }

    /// A finer group's reach, and the cap on it if it's a part of a model.
    /// Never lets a file's mistake put a finer group ahead of its coarser one.
    #[inline]
    pub(crate) fn reach_of(&self, cell: u32, k: &ChildRef, above: f32, cap: f32) -> (f32, f32) {
        let model = k.tier & meta::MODEL != 0;
        let own = k.error * self.reach;
        // A little less at each step, so that the coarser one always comes first. A model's coarsest form hangs from the land, and from it
        // hang the batches of its copies: without it none of them could be shown.
        let cap = match cap {
            _ if !model => match self.stays_across(cell, k.group) {
                _ if k.tier & meta::COPIES == 0 => match self.carries(cell, k.group) {
                    Some(far) => return ((k.error * self.reach).max(far / self.whole(1.0)).min(above * BAND), STAYS),
                    None => NO_CAP,
                },
                across if !self.cfg.copies_stay || across <= 0.0 => NO_CAP,
                across if across < self.cfg.big => STAYS_SMALL,
                _ => STAYS,
            },
            // Land that carries something has `STAYS`, not `NO_CAP`. The last shapes on it are the same as on any other.
            _ if cap >= NO_CAP && self.cfg.copies_stay => self.coarsest(cell, k.group, above),
            _ if cap >= NO_CAP || cap < 0.0 => above * 0.98,
            _ => cap * 0.98,
        };
        (own.min(above * BAND), cap)
    }

    /// No finer group is wanted from further off, whatever it is.
    #[inline]
    fn farthest(&self, cell: u32, k: &ChildRef) -> f32 {
        let far = k.error * self.reach;
        if k.tier & (meta::MODEL | meta::COPIES) == 0 && let Some(stays) = self.carries(cell, k.group) {
            return far.max(stays);
        }
        if self.cfg.copies_stay && k.tier & (meta::MODEL | meta::COPIES) != 0 { self.whole(far) } else { far }
    }

    /// Looks at one finer group that isn't linked yet. Returns how long it can be ignored.
    fn consider(&mut self, parent: u32, bit: u32, cell: u32, at: V3, k: &ChildRef, sure: bool) -> f32 {
        if k.error < self.cfg.finest {
            return LONG;
        }
        let bx = k.bounds();
        // Most are far off, whoever sees them.
        let far = self.farthest(cell, k);
        let eye = box_dist(at, &bx);
        let gap = eye - (far * self.cfg.lead_mul.max(1.0) + (self.cfg.lead_s * self.stats.margin * self.pace).max(len(self.path)));
        if gap > FAR_OFF {
            return gap;
        }
        let least = if k.tier & (meta::MODEL | meta::COPIES) != 0 { self.nearest(at, cell, k.group, false) } else { Least::BOX };
        // Never let a file's mistake put a finer group ahead of its coarser one.
        let up = &self.nodes[parent as usize];
        let tight = tighter(up.tight);
        let (reach, cap) = self.reach_of(cell, k, up.reach, up.cap);
        let held = self.seats.held(self.places[cell as usize].content, Needing::of(k), tight);
        // A visible child only needs a hash lookup if it will be linked.
        let visible = self.kid_seen(up, sure, bit, [cell, k.group], &bx);
        let lookup = || self.by_key.get(key(cell, k.group));
        let mut there = if visible { None } else { lookup() };
        let seen = visible || there.is_some_and(|id| !self.nodes[id as usize].is(UNSEEN));
        let distances = (self.distances(at, &bx, least.near, eye), least.until);
        let (want, slack) = self.wanted(distances, [reach, cap, held], self.cfg.lead_s, [false, seen]);
        if !want {
            if !seen && self.wanted(distances, [reach, cap, held], self.cfg.lead_s, [false, true]).0 {
                let px = self.cfg.limit_px * self.whole(reach) / eye.max(least.near).max(1.0);
                return slack.min(self.waits_for_view(cell, k.group, &bx, px));
            }
            return slack;
        }
        if visible { there = lookup(); }
        self.link_kid([parent, bit, cell], k, bx, [reach, cap, tight], there, seen)
    }

    /// For a test: what `consider` goes by for this finer group of a coarser one that is there.
    pub(crate) fn explains(&self, parent: u32, group: u32) -> String {
        let up = &self.nodes[parent as usize];
        let a = &self.pages.assets[up.asset as usize];
        let mut at = a.kids;
        for bit in 0..if a.has_record { u32::from(a.kids_n) } else { 0 } {
            let k = self.kid_lists.step(&mut at, bit as usize);
            if k.group != group {
                continue;
            }
            let (cell, bx) = (up.cell, k.bounds());
            let eye = box_dist(self.local(cell), &bx);
            let least = self.nearest(self.local(cell), cell, group, false);
            let (reach, cap) = self.reach_of(cell, &k, up.reach, up.cap);
            let held = self.seats.held(self.places[cell as usize].content, Needing::of(&k), tighter(up.tight));
            let visible = self.kid_seen(up, self.sure(up), bit, [cell, group], &bx);
            let there = self.by_key.get(key(cell, group)).map(|id| &self.nodes[id as usize]);
            let distances = (self.distances(self.local(cell), &bx, least.near, eye), least.until);
            let wants = [true, false].map(|seen| self.wanted(distances, [reach, cap, held], self.cfg.lead_s, [false, seen]));
            return format!("its bit {}, on {}, unseen {}, kid visible {visible}, unseen {:?}, reach {reach:.0}, cap {cap:.0}, held {held:.0}, {eye:.0} m off, nearest {:.0} until {:.0}, wanted seen and not {wants:?}",
                up.kids >> bit & 1, up.is(ON), up.is(UNSEEN), there.map(|n| n.is(UNSEEN)), least.near, least.until);
        }
        format!("it doesn't list {group}")
    }

    /// `consider` with `round_leads`, for someone who may sleep for `slack` metres. Returns what is left of that.
    /// Most aren't wanted even if they are in the view, and what is outside is wanted within less. So where
    /// something lies matters only for the few whose distance could shorten the sleep.
    fn consider_round(&mut self, [parent, bit, cell]: [u32; 3], at: V3, k: &ChildRef, page: f32, slack: f32) -> f32 {
        if k.error < self.cfg.finest {
            return slack;
        }
        let bx = k.bounds();
        let eye = box_dist(at, &bx);
        let gap = eye - (self.farthest(cell, k) + page);
        if gap > FAR_OFF {
            return slack.min(gap);
        }
        let least = if k.tier & (meta::MODEL | meta::COPIES) != 0 { self.nearest(at, cell, k.group, false) } else { Least::BOX };
        let d = eye.max(least.near);
        let up = &self.nodes[parent as usize];
        let (reach, cap) = self.reach_of(cell, k, up.reach, up.cap);
        let (want, sleep) = self.round_wanted([d, least.until], [reach, cap], page, [false, true]);
        if !want {
            if sleep >= slack {
                return slack;
            }
            let (_, outside) = self.round_wanted([d, least.until], [reach, cap], page, [false, false]);
            if outside == sleep || !self.winners.by_view {
                return slack.min(sleep);
            }
        }
        let tight = tighter(up.tight);
        let visible = self.kid_seen(up, true, bit, [cell, k.group], &bx);
        let there = self.by_key.get(key(cell, k.group));
        let seen = visible || there.is_some_and(|id| !self.nodes[id as usize].is(UNSEEN));
        let in_view = want;
        let (want, sleep) = if seen { (want, sleep) } else { self.round_wanted([d, least.until], [reach, cap], page, [false, false]) };
        if !want {
            if in_view {
                let px = self.cfg.limit_px * self.whole(reach) / d.max(1.0);
                return slack.min(sleep).min(self.waits_for_view(cell, k.group, &bx, px));
            }
            return slack.min(sleep);
        }
        slack.min(self.link_kid([parent, bit, cell], k, bx, [reach, cap, tight], there, seen))
    }

    fn link_kid(
        &mut self, [parent, bit, cell]: [u32; 3], k: &ChildRef, bx: Box3,
        [reach, cap, tight]: [f32; 3], there: Option<u32>, seen: bool,
    ) -> f32 {
        let Some(id) = there.or_else(|| self.create(cell, k, bx, [reach, cap])) else {
            return 2.0; // no room: try again soon
        };
        let n = &mut self.nodes[id as usize];
        if n.linked == n.need {
            return LONG; // the file is wrong about its parents; stay coarse
        }
        if !self.may_hang(id, parent) {
            return LONG; // once it stands it looks again
        }
        self.weigh(id, 1.0);
        let n = &mut self.nodes[id as usize];
        n.parents[usize::from(n.linked)] = parent << 5 | bit;
        n.linked += 1;
        if there.is_none() && !seen {
            n.flags |= UNSEEN;
        }
        n.reach = n.reach.min(reach);
        n.cap = n.cap.min(cap);
        n.tight = n.tight.min(tight);
        self.nodes[parent as usize].kids |= 1 << bit;
        self.weigh(id, -1.0);
        if self.nodes[id as usize].is(ON) {
            self.nodes[parent as usize].kids_on |= 1 << bit;
            self.show(parent);
        }
        self.cut_due.push(id);
        if seen {
            // Until now only a coarser group that nobody sees may have listed it.
            self.see(id, true);
        }
        LONG
    }

    pub(crate) fn create(&mut self, cell: u32, k: &ChildRef, bx: Box3, [reach, cap]: [f32; 2]) -> Option<u32> {
        let content = self.places[cell as usize].content;
        let id = *self.free_nodes.last()?;
        let have = self.pages.table.get(key(content, k.group));
        let asset = have.or_else(|| self.pages.add(key(content, k.group), k.first_page, k.pages))?;
        self.free_nodes.pop();
        self.occupied[id as usize / 64] |= 1 << (id % 64);
        let first = std::mem::replace(&mut self.pages.assets[asset as usize].users, id);
        if first != NONE {
            self.nodes[first as usize].same_prev = id;
        }
        self.nodes[id as usize] = Node {
            bx,
            reach,
            cap,
            cell,
            group: k.group,
            asset,
            same_next: first,
            coarse: k.coarse_tris() as f32,
            tris: k.tris,
            flags: USED | Needing::of(k).flags(),
            tier: k.tier & !(meta::MODEL | meta::COPIES),
            need: k.parents,
            space: k.space,
            shader: k.shader,
            pages: k.pages,
            thins: k.tier & meta::COPIES != 0 && self.costs[content as usize].thins(k.group),
            wakes: self.stands[content as usize].wakes(k.group),
            ..Node::EMPTY
        };
        self.by_key.insert(key(cell, k.group), id);
        self.acquire(asset, have.is_none(), id, reach);
        self.want_due.push(id);
        Some(id)
    }

    fn remove(&mut self, id: u32) {
        let n = self.nodes[id as usize];
        if n.tex_on != Marks::NONE {
            let a = &self.pages.assets[n.asset as usize];
            let (mut at, count) = (Walk::from(a.tex), usize::from(a.tex_n));
            for i in 0..count {
                let t = self.tex_lists.next_block(&mut at);
                if n.tex_on.has(i) {
                    self.use_tiles(id, i, &t, false);
                }
            }
        }
        for &p in n.parents() {
            self.nodes[(p >> 5) as usize].kids &= !(1 << (p & 31));
            self.want_due.push(p >> 5);
            if self.cfg.copies_stay {
                self.cut_due.push(p >> 5); // it may have stood only for this one: `bears`
            }
        }
        if n.same_prev == NONE {
            self.pages.assets[n.asset as usize].users = n.same_next;
        } else {
            self.nodes[n.same_prev as usize].same_next = n.same_next;
        }
        if n.same_next != NONE {
            self.nodes[n.same_next as usize].same_prev = n.same_prev;
        }
        self.by_key.remove(key(n.cell, n.group));
        self.cut_wheel.remove(id);
        self.want_wheel.remove(id);
        self.gaps.forget(id);
        self.nodes[id as usize] = Node::EMPTY;
        self.occupied[id as usize / 64] &= !(1 << (id % 64));
        self.free_nodes.push(id);
        self.release(n.asset);
    }

    fn use_tiles(&mut self, id: u32, i: usize, t: &TexRef, want: bool) {
        let content = self.places[self.nodes[id as usize].cell as usize].content;
        // For near pages, what goes where a first tile would is the list of pages with one.
        let (flag, first) = if t.block & NEAR == 0 { (TILE, t.block) } else { (0, t.tiles >> 16) };
        let pool = self.pool_mut(flag);
        let have = pool.table.get(key(content, t.block));
        if want {
            let Some(a) = have.or_else(|| pool.add(key(content, t.block), first, t.count() as u8)) else {
                self.near_refused = if t.is_near() { self.frame } else { self.near_refused };
                return;
            };
            pool.assets[a as usize].picture = flag == TILE && t.tiles & PICTURE != 0;
            pool.assets[a as usize].whole = flag == TILE && t.tiles & WHOLE != 0;
            self.nodes[id as usize].tex_on.set(i, true);
            let reach = self.tex_reach(id, t);
            self.acquire(a | flag, have.is_none(), id, reach);
        } else if let Some(a) = have {
            self.nodes[id as usize].tex_on.set(i, false);
            self.release(a | flag);
        }
    }

    /// How far off a group's texture or near pages count, for the order of loading.
    fn tex_reach(&self, id: u32, t: &TexRef) -> f32 {
        let reach = if t.is_near() {
            self.live_of(self.nodes[id as usize].asset, 1) * self.near_share
        } else if t.tiles & WHOLE != 0 && self.cfg.sabotage != Sabotage::LampsWait {
            -LAMPS_PX
        } else if t.tiles & SKY != 0 {
            -SKY_PX[usize::from(t.reach <= SKY_SHARP)]
        } else {
            t.reach * self.line_share
        };
        reach.min(self.nodes[id as usize].reach)
    }

    fn claim_tex(&mut self, id: u32, t: &TexRef) {
        let flag = if t.block & NEAR == 0 { TILE } else { 0 };
        let content = self.places[self.nodes[id as usize].cell as usize].content;
        if let Some(a) = self.pool_mut(flag).table.get(key(content, t.block)) {
            self.claim(a | flag, id, self.tex_reach(id, t));
        }
    }

    /// What several copies of a zone share is as urgent as for the one that needs it most. That changes: one comes
    /// into view, another goes out of it. So whoever is looked at says what it's worth to them, until it is there.
    fn claim(&mut self, h: u32, who: u32, reach: f32) {
        let a = self.asset(h);
        if a.who == who || a.refs < 2 || a.state == State::Live || self.cfg.sabotage == Sabotage::FirstUserCounts {
            return;
        }
        self.rescore(h);
        let (need_at, rank, off) = self.score_of(h, who, reach);
        let a = self.asset_mut(h);
        if rank < a.rank {
            (a.who, a.reach, a.need_at, a.rank, a.off) = (who, reach, need_at, rank, off);
        }
    }

    fn acquire(&mut self, h: u32, new: bool, who: u32, reach: f32) {
        let (need_at, rank, off) = self.score_of(h, who, reach);
        let a = self.asset_mut(h);
        a.refs += 1;
        let first = a.refs == 1;
        if first || rank < a.rank {
            (a.who, a.reach, a.need_at, a.rank, a.off) = (who, reach, need_at, rank, off);
        }
        let n = a.places();
        if first {
            self.pool_mut(h).needed += n;
        }
        if new {
            self.asset_mut(h).list_at = self.queued.len() as u32;
            self.queued.push(h);
        } else if first {
            self.pool_mut(h).unpark(h & !TILE); // it was loaded but spare
            self.turn(h, true);
        }
    }

    fn release(&mut self, h: u32) {
        let a = self.asset_mut(h);
        a.refs -= 1;
        if a.refs > 0 {
            return;
        }
        let a = *a;
        self.pool_mut(h).needed -= a.places();
        match a.state {
            State::Live if a.whole => self.unload(h, Some(self.frame.saturating_sub(1))),
            State::Live => {
                self.pool_mut(h).park(h & !TILE);
                self.turn(h, false);
            }
            State::Queued => {
                self.unlist(h, false);
                self.pool_mut(h).forget(h & !TILE);
            }
            State::Sent | State::Held => {
                self.drops.push(self.number(a.ticket));
                self.stats.cancelled += 1;
                if a.state == State::Held {
                    self.unlist(h, true);
                }
                self.close_ticket(h);
                self.unload(h, None);
            }
            State::Free => {}
        }
    }

    fn turn(&mut self, h: u32, coming: bool) {
        let (now, ease_s) = (self.now, self.cfg.ease_s);
        self.asset_mut(h).turn(coming, now, ease_s);
    }

    /// Takes an asset out of `queued` or `held`.
    fn unlist(&mut self, h: u32, held: bool) {
        let at = self.asset(h).list_at as usize;
        let list = if held { &mut self.held } else { &mut self.queued };
        list.swap_remove(at);
        if let Some(&moved) = list.get(at) {
            self.asset_mut(moved).list_at = at as u32;
        }
    }

    pub(crate) fn tile_change(&mut self, h: u32, loaded: bool) {
        let a = self.asset(h);
        let (content, first) = ((a.key >> 32) as u32, a.key as u32);
        let change = TileChange { content, first, count: a.n, loaded, slots: a.slots };
        self.tile_changes.push(change);
    }

    /// Gives back an asset's slots and lists, and forgets it. `drawn` is the last frame
    /// that may have used it.
    fn unload(&mut self, h: u32, drawn: Option<u32>) {
        let a = *self.asset(h);
        if h & TILE != 0 && a.state == State::Live {
            self.tile_change(h, false);
        } else if h & TILE == 0 && a.state == State::Live {
            self.pair(h, false);
        }
        if a.has_record {
            self.kid_lists.drop_list(a.kids);
            self.kid_lists.drop_list(a.ups);
            self.tex_lists.drop_list(a.tex);
        }
        let pool = self.pool_mut(h);
        for &s in &a.slots[..a.placed() as usize] {
            match drawn {
                Some(frame) => pool.slots.give(s, frame),
                None => pool.slots.give_now(s),
            }
        }
        pool.forget(h & !TILE);
    }

    /// Drops spare things, oldest first, so that new ones always find a slot. Nothing with a
    /// finer group loaded is ever spare: that group's node keeps it wanted.
    pub(crate) fn make_room(&mut self) {
        for h in [0, TILE] {
            let limit = if h == 0 { self.cfg.page_limit } else { self.cfg.tile_limit };
            let low = (limit / 64).clamp(MAX_PAGES as u32 * 2, 256);
            // A page found no run of pieces: something old goes, however much is free in all.
            let lie = if h == 0 { self.pages.slots.blocks.as_mut().and_then(|b| b.lie.as_mut()) } else { None };
            let mut more = lie.map_or(0, |l| if std::mem::take(&mut l.tight) { 4u32 } else { 0 });
            for _ in 0..256 {
                let p = self.pool(h);
                let ready = (p.slots.free() + p.slots.waiting()) as u32;
                let short = p.needed + p.spare > limit || ready < p.promised + low || (h == 0 && self.lists_short())
                    || p.slots.blocks.as_ref().is_some_and(|b| b.short()) || more > 0;
                if !short {
                    break;
                }
                // A picture's tiles stay until it has faded out.
                let whole = self.cfg.sabotage != Sabotage::CutPicturesShort;
                let fades = |a: &Asset| whole && a.picture && a.shows(self.now, self.cfg.ease_s) > 0.0;
                let Some(id) = p.oldest(fades) else { break };
                // Only groups keep a record of when they were drawn. Else assume the last frame.
                let drawn = if h == 0 && !self.is_near(id) { p.assets[id as usize].drawn } else { self.frame - 1 };
                self.pool_mut(h).unpark(id);
                self.unload(id | h, Some(drawn));
                more = more.saturating_sub(1);
            }
        }
    }

    /// Spare pages keep their lists too, so those can run short long before the slots do.
    fn lists_short(&self) -> bool {
        self.kid_lists.left() < self.cfg.kid_chunks as usize / 8 || self.tex_lists.left() < self.cfg.tex_chunks as usize / 8
    }

    // ---- The order of loading ----

    /// The earliest moment this could be wanted: at top speed straight at it, or sooner
    /// along the path being flown.
    fn need_at(&self, who: u32, reach: f32) -> f64 {
        let n = &self.nodes[who as usize];
        let at = self.local(n.cell);
        let reach = self.loads_from([reach, n.cap], !n.is(UNSEEN)).min(self.held(n));
        let least = self.nearest(at, n.cell, n.group, false);
        let mut t = (least.from(box_dist(at, &n.bx), reach) - reach) / self.pace;
        if t > 0.0 {
            let to = sub(std::array::from_fn(|k| (n.bx[k] + n.bx[k + 3]) * 0.5), at);
            let ahead = dot(to, self.path) / (len(to) * len(self.path)).max(1.0);
            let soonest = t;
            t *= 1.25 - 0.25 * ahead;
            let (dp, along) = path_dist(at, self.path, &n.bx);
            let dp = dp.max(least.near - len(self.path)).max(reach + least.until - len(self.path));
            if dp < reach {
                let back = (reach * reach - dp * dp).sqrt();
                t = t.min(((along * len(self.path) - back) / self.speed.max(1.0)).max(soonest));
            }
        }
        self.now + f64::from(t)
    }

    /// When it's needed, its place in the order of loading, and what its absence costs near by.
    /// `shape`: its absence leaves a shape wrong, and not just a surface plain. `tile`: only blurred.
    /// A sky has minus its pixels for a reach: it shows from its own cell, at any height.
    pub(crate) fn score(&self, who: u32, reach: f32, [shape, tile]: [bool; 2]) -> (f64, f64, f32) {
        let n = &self.nodes[who as usize];
        let at = self.local(n.cell);
        if reach < 0.0 {
            let to = at[0].abs().max(at[2].abs()) - PITCH * 0.5;
            let need_at = self.now + f64::from(to / self.pace);
            let px = if SKY_FLIES.contains(&self.speed) { SKY_FLOWN_PX.max(-reach) } else { -reach };
            let soon = self.sky_ahead(at) <= SKY_EDGE;
            // Until the picture was good once, and only in the zone that the camera was put into. So no way over a border changes.
            let is_new = !self.landed && self.places[n.cell as usize].origin.cell == self.put_in;
            if to <= 0.0 && is_new && (SKY_PX[0]..LAMPS_PX).contains(&-reach) && self.cfg.sabotage != Sabotage::SkyWaits {
                return (need_at, SKY_HERE, px);
            }
            return if to > 0.0 && !soon { (need_at, need_at, 0.0) } else { (need_at, IN_VIEW - f64::from(px.log2()), px) };
        }
        let need_at = self.need_at(who, reach);
        let away = box_dist(at, &n.bx).max(self.nearest(at, n.cell, n.group, false).near);
        let px = self.cfg.limit_px * self.whole(reach) / away.max(AT_LEAST) * if tile { BLUR_COUNTS } else { 1.0 };
        let middle: V3 = std::array::from_fn(|k| (n.bx[k] + n.bx[k + 3]) * 0.5 - at[k]);
        let radius = 0.5 * len(std::array::from_fn(|k| n.bx[k + 3] - n.bx[k]));
        // In the picture and not behind something, as far as the card has said.
        // What something seen waits for counts as seen, wherever it lies.
        let called = self.winners.on && self.winners.fresh(n.called);
        let seen = called || !n.is(UNSEEN) && self.in_view_soon(middle, radius);
        // Before a flight begins, an outline against the sky counts for more, where that makes a difference. Not
        // for what nobody sees: that would take the line from the picture.
        let sky = self.follow.sky;
        let px = if sky > 1.0 && seen && shape && px * sky >= self.fly_px() && self.has_sky_behind(at, n.cell, n.group, &n.bx) { px * sky } else { px };
        // A coarser group always hurts more than the finer ones inside it, so the way down to what
        // is at one's feet comes in the right order.
        let missing = need_at <= self.now;
        let worst = -f64::from(px.max(1.0).log2());
        let ladder = self.ladder(reach);
        let soon = f64::from((away - ladder) / self.pace);
        // Without its coarsest whole form a thing in the view isn't there at all, so that comes before every finer step.
        let whole = self.cfg.copies_stay && missing && seen && shape && crate::brain::keeps_all(self.cap_of(n));
        let here = self.arrive.grows && missing && shape && away <= HERE_M && px >= if seen { self.fly_px() } else { LADDER_PX };
        let rank = if whole || here {
            LADDER_HERE + worst
        } else if missing && shape && px >= LADDER_PX {
            // With all large copies all round there is so much of it that the picture would wait for what is behind one's back.
            let waited = self.cfg.copies_stay && self.unseen && away <= STREET_M;
            let behind = !seen && self.winners.on && (self.opening() || self.cfg.copies_stay) && !waited;
            if behind { LADDER_LATER + worst } else { LADDER + worst }
        } else if missing && seen {
            IN_VIEW + worst
        } else if shape && soon < f64::from(self.cfg.lead_s) {
            LADDER_SOON + soon.max(0.0)
        } else if missing {
            BEHIND + worst
        } else {
            need_at
        };
        (need_at, rank, if !seen || need_at > self.now { 0.0 } else if away < NEAR_BY { px } else { -px })
    }

    /// Does the camera see any of a ball, now or within a quarter of a second on its way?
    fn in_view_soon(&self, c: V3, radius: f32) -> bool {
        self.sizes.in_view_soon(c, radius, self.vel)
    }

    /// Near pages without which a loaded shape doesn't come on. So they are worth all that it would change. Once it is
    /// drawn, they only change its look.
    fn holds_up(&self, h: u32, who: u32) -> bool {
        self.cfg.sabotage != Sabotage::NearLast && self.is_near(h) && !self.nodes[who as usize].is(ON)
    }

    fn score_of(&self, h: u32, who: u32, reach: f32) -> (f64, f64, f32) {
        let holds_up = self.holds_up(h, who);
        self.score(who, if holds_up { self.nodes[who as usize].reach } else { reach }, [self.is_shape(h), h & TILE != 0])
    }

    fn rescore(&mut self, h: u32) {
        let (who, reach) = (self.asset(h).who, self.asset(h).reach);
        if self.nodes[who as usize].is(USED) {
            let (need_at, rank, off) = self.score_of(h, who, reach);
            let a = self.asset_mut(h);
            (a.need_at, a.rank, a.off) = (need_at, rank, off);
        }
    }

    /// After a turn: what is on its way and wasn't in view when it was asked for may be missing in the picture now, and
    /// the loaders may have put it behind everything else.
    fn ask_sooner(&mut self) {
        for t in 0..TICKETS {
            let h = self.tickets[t].asset;
            if !self.tickets[t].open || self.asset(h).state != State::Sent || !self.nodes[self.asset(h).who as usize].is(USED) {
                continue;
            }
            let (who, reach, was) = (self.asset(h).who, self.asset(h).reach, self.asset(h).off);
            let off = self.score_of(h, who, reach).2;
            self.asset_mut(h).off = off;
            if was == 0.0 && off != 0.0 {
                self.sooner.push(Sooner { ticket: self.number(t as u32), px: off.abs() });
            }
        }
    }

    /// Where something stands in the order of loading if it is looked at now.
    pub(crate) fn rank_now(&self, a: &Asset, shape: bool) -> f64 {
        let waited_for = !shape && self.cfg.sabotage != Sabotage::NearLast && !self.nodes[a.who as usize].is(ON);
        let reach = if waited_for { self.nodes[a.who as usize].reach } else { a.reach };
        self.score(a.who, reach, [shape, false]).1
    }

    fn rank(&self, h: u32) -> f64 {
        let a = self.asset(h);
        // Finish what was started.
        if a.copied > 0 { f64::MIN } else { a.rank + if self.is_shape(h) || self.holds_up(h, a.who) { 0.0 } else { TILE_WAITS } }
    }

    /// The order to ask in. A loader unpacks a dozen pages at a time, so of what matters about as much, to half
    /// a doubling of its error, what lies side by side in a file comes in one go.
    fn by_file(&self, h: u32) -> f64 {
        let (a, rank) = (self.asset(h), self.rank(h));
        if rank == f64::MIN {
            return rank;
        }
        let at = u64::from(h & TILE != 0) << 44 | (a.key >> 32 & 0xF_FFFF) << 24 | u64::from(a.first & 0xFF_FFFF);
        ((rank * 2.0).floor() + at as f64 / (1u64 << 45) as f64) * 0.5
    }

    /// Is it still the first picture, or the first after a jump? Then nothing moves smoothly yet
    /// that a large copy could disturb. Nor does it where nobody sees it.
    pub(crate) fn opening(&self) -> bool {
        self.unseen || self.settling && self.stats.seen_px.iter().any(|&px| px >= OPEN_PX)
    }

    pub(crate) fn copy_in(&mut self, bytes: u32) {
        let mut room = bytes / PAGE_BYTES;
        for k in 0..self.held.len() {
            self.rescore(self.held[k]);
        }
        // Pieces that found no room side by side, so nothing that needs as many has to try.
        let mut too_long = u8::MAX;
        while room > 0 {
            let next = |h: &u32| too_long == u8::MAX || h & TILE != 0 || self.takes_next(*h) < too_long;
            let Some(h) = self.held.iter().copied().filter(next).min_by(|&a, &b| self.rank(a).total_cmp(&self.rank(b))) else { return };
            let mut last = false;
            while room > 0 && !last {
                let a = self.asset(h);
                let (ticket, part) = (a.ticket, a.copied);
                let (mut slot, mut at) = (NO_SLOT, NONE);
                // Pictures that are always whole take no place in the pool.
                if !a.whole {
                    if self.pool(h).slots.free() == 0 { return }
                    if h & TILE == 0 && let Some(b) = &mut self.pages.slots.blocks {
                        let Some(place) = b.place(ticket as usize, part as usize) else {
                            // Old pages go for it. Where there are none left it may wait for good, and what fits into the gaps
                            // mustn't wait behind it: 296 groups stood in line behind 32 on a phone, some of them all there was of a thing.
                            if self.pages.spare > 0 || self.cfg.sabotage == Sabotage::WaitBehindLongOnes { return }
                            too_long = b.ticket[ticket as usize][part as usize];
                            break;
                        };
                        at = place;
                    }
                    let Some(free) = self.pool_mut(h).slots.take() else { return };
                    self.pool_mut(h).promised -= 1;
                    slot = free;
                }
                let a = self.asset_mut(h);
                a.slots[usize::from(part)] = slot;
                a.copied += 1;
                last = a.copied == a.n;
                // The entire group was funded before send. The reservation now
                // belongs to this slot until cancellation or its GPU fence.
                if h & TILE == 0 && let Some(b) = &mut self.pages.slots.blocks {
                    b.copied(ticket as usize, part as usize, slot, at);
                }
                self.copies.push(CopyIn { ticket: self.number(ticket), tiles: h & TILE != 0, part, slot, last });
                room -= 1;
            }
            if last {
                self.finish(h);
            }
        }
    }

    /// So many KiB takes the next page of a group that has come.
    fn takes_next(&self, h: u32) -> u8 {
        let a = self.asset(h);
        self.pages.slots.blocks.as_ref().map_or(0, |b| b.ticket[a.ticket as usize][usize::from(a.copied)])
    }

    fn finish(&mut self, h: u32) {
        self.unlist(h, true);
        self.close_ticket(h);
        // The stored deadline can be old, from before the camera or the quality changed.
        self.rescore(h);
        let now = self.now;
        let a = self.asset_mut(h);
        a.state = State::Live;
        a.tries = 0;
        let (delay, slack, n) = ((now - a.asked_at) as f32, (a.need_at - now) as f32, u32::from(a.n));
        self.line.copied(n, delay);
        let a = self.asset_mut(h);
        a.late = slack < 0.0;
        a.sharp_from = now;
        (a.shown, a.turned_at, a.coming) = (0.0, now, true);
        if h & TILE != 0 {
            self.tile_change(h, true);
        } else {
            self.pair(h, true);
        }
        let near = self.is_near(h);
        let a = self.asset(h);
        let user = a.users;
        let s = &mut self.stats;
        s.delay_max = s.delay_max.max(delay);
        s.delay_sum += f64::from(delay) * f64::from(n);
        if h & TILE == 0 {
            s.slack_min = s.slack_min.min(slack);
            s.copied_pages += n;
            s.overdue_pages += if slack < 0.0 && !near { n } else { 0 };
        } else {
            s.copied_tiles += n;
            s.late_tiles += if slack < 0.0 { n } else { 0 };
        }
        self.wake_users(user);
    }

    /// Will it stay away, by all that is known? The last answer brought nothing, and what was given up is
    /// refused at once each time. A question that stays open for longer may bring it after all.
    fn is_lost(&self, h: u32) -> bool {
        let a = self.asset(h);
        a.lost && (a.state != State::Sent || self.now - a.asked_at < REFUSED_S)
    }

    /// Counts what the line still has to bring. What is lost doesn't count, or detail would wait for it
    /// for ever.
    fn wait_for(&mut self, h: u32) {
        let a = self.asset(h);
        if self.is_lost(h) {
            match a.state {
                State::Sent => self.stats.lost_pages += u32::from(a.n),
                _ => self.stats.lost_queued += 1,
            }
            return;
        }
        let (n, soon) = (u32::from(a.n), a.need_at < self.now + f64::from(self.cfg.lead_s));
        let view = a.rank < LADDER_LATER;
        let w = &mut self.follow.waiting;
        w[0] += if view { n } else { 0 };
        w[1] += if view || soon { n } else { 0 };
    }

    fn miss(&mut self, h: u32) {
        let (off, kind) = (self.asset(h).off, usize::from(h & TILE != 0 || self.is_near(h)));
        self.missing[0][kind] = self.missing[0][kind].max(off);
        self.missing[1][kind] = self.missing[1][kind].max(off.abs());
    }

    pub(crate) fn ask(&mut self) {
        // Deadlines drift slowly, so refresh a few each frame. A turn changes what comes first at once.
        let all = self.cfg.sabotage != Sabotage::KeepOldOrder && self.sizes.new_order();
        for _ in 0..if all { self.queued.len() } else { self.queued.len().min(self.paced(192) as usize) } {
            self.rescore = (self.rescore + 1) % self.queued.len();
            self.rescore(self.queued[self.rescore]);
        }
        if all {
            self.ask_sooner();
        }
        const PICK: usize = 32;
        let mut most = [(f64::MAX, NONE); PICK * MOST_PACE as usize];
        let n = if self.opening() { most.len() } else { self.paced(PICK as u32) as usize };
        let best = &mut most[..n];
        self.missing = [[0.0; 2]; 2];
        self.follow.waiting = [0; 2];
        (self.stats.lost_pages, self.stats.lost_queued, self.stats.no_room) = (0, 0, 0);
        let mut tiles = 0;
        for i in 0..self.held.len() {
            self.miss(self.held[i]);
        }
        for i in 0..TICKETS {
            if self.tickets[i].open {
                let h = self.tickets[i].asset;
                self.miss(h);
                if self.asset(h).state == State::Sent {
                    self.wait_for(h);
                }
            }
        }
        for i in 0..self.queued.len() {
            let h = self.queued[i];
            self.miss(h);
            self.wait_for(h);
            tiles += u32::from(h & TILE != 0 && !self.is_lost(h));
            let at = self.by_file(h);
            if at < best[n - 1].0 && self.asset(h).not_before <= self.now {
                let mut i = n - 1;
                while i > 0 && best[i - 1].0 > at {
                    best[i] = best[i - 1];
                    i -= 1;
                }
                best[i] = (at, h);
            }
        }
        let room = self.line.room(self.now, self.cfg.queue_s, self.follow.under_way(), self.dt).min(self.cfg.ring_pages);
        self.stats.under_way_most = room;
        // Without room for one, smaller ones that matter less must not take what comes free. But a
        // full pool of tiles keeps no page waiting, nor the other way round.
        let mut shut = [false; 2];
        let hurry = self.hurry_px();
        for &mut (_, h) in best {
            let pool = usize::from(h & TILE != 0);
            if h == NONE || shut == [true; 2] {
                break;
            }
            // What nobody sees yet only fills up the line. A long queue of it would hold up every step
            // on the way down to what is in view.
            let rank = self.asset(h).rank;
            let full = if self.follow.rate == 0.0 || rank < LADDER_LATER { room } else { (room / 2).max(Line::LEAST as u32) };
            // Without what one has to see to fly nothing begins, and the loaders bring the most urgent first. So
            // that never waits until older questions are answered, and all others leave it some room.
            // Where nearly everything is on the ladder, only what is right here: each step down it waits for the one before.
            let hurries = self.follow.rate > 0.0 && rank < if self.arrive.grows { LADDER_HERE } else { IN_VIEW - f64::from(hurry.log2()) };
            // Before anybody knows the line nothing hurries, and all may come: from the disk it does at once.
            if self.follow.only && self.follow.rate > 0.0 && !hurries && self.ring_used > 0 {
                continue;
            }
            let full = if hurries { self.cfg.ring_pages } else { full.min(self.cfg.ring_pages / 2) };
            if !hurries && self.free_tickets.len() < TICKETS / 4 {
                shut[pool] = true;
                self.line.pressed = true;
                continue;
            }
            if !shut[pool] && !self.send(h, full) {
                shut[pool] = true;
                self.line.pressed = true;
                // It is the first of its kind, so nothing after it gets in either.
                if pool == 1 && self.tiles.promised == 0 && !self.has_room(h) && self.blurs_no_more() {
                    self.stats.no_room = tiles;
                }
            }
        }
        // Tiles that find no room stand at the front for as long as they are wanted. What takes no room in the pool mustn't
        // wait behind them for ever.
        let may = self.free_tickets.len() >= TICKETS / 4 && !(self.follow.only && self.follow.rate > 0.0 && self.ring_used > 0);
        if shut[1] && may {
            let whole = self.queued.iter().copied().filter(|&h| h & TILE != 0 && self.asset(h).whole && self.asset(h).not_before <= self.now);
            if let Some(h) = whole.min_by(|&a, &b| self.by_file(a).total_cmp(&self.by_file(b))) {
                self.send(h, (room / 2).max(Line::LEAST as u32).min(self.cfg.ring_pages / 2));
            }
        }
        for _ in 0..16 {
            self.timeout_at = (self.timeout_at + 1) % TICKETS;
            let t = self.tickets[self.timeout_at];
            if t.open && self.asset(t.asset).state == State::Sent && self.now - self.asset(t.asset).asked_at > self.cfg.timeout_s {
                self.drops.push(self.number(self.timeout_at as u32));
                self.stats.timeouts += 1;
                self.ask_again(t.asset);
            }
        }
    }

    fn has_room(&self, h: u32) -> bool {
        let p = self.pool(h);
        let takes = self.asset(h).places();
        takes == 0 || (p.slots.free() + p.slots.waiting()) as u32 + p.spare >= p.promised + takes
    }

    fn send(&mut self, h: u32, ring: u32) -> bool {
        let a = *self.asset(h);
        let n = u32::from(a.n);
        if self.ring_used + n > ring || !self.has_room(h) {
            return false;
        }
        let Some(ticket) = self.free_tickets.pop() else { return false };
        // Reserve atomically *before* the first copy, even before the fetch.
        // On shortage this asset stays queued and its parent stays on screen.
        if h & TILE == 0 && let Some(b) = &mut self.pages.slots.blocks && !b.reserve(ticket as usize, n as usize) {
            self.free_tickets.push(ticket);
            return false;
        }
        let t = &mut self.tickets[ticket as usize];
        // Serials wrap long after any answer could still be on its way.
        *t = Ticket { asset: h, serial: (t.serial + 1) % (u32::MAX / TICKETS as u32), open: true };
        self.unlist(h, false);
        self.ring_used += n;
        self.pool_mut(h).promised += a.places();
        let now = self.now;
        let x = self.asset_mut(h);
        (x.state, x.ticket, x.asked_at) = (State::Sent, ticket, now);
        self.stats.asked += 1;
        if a.lost {
            self.stats.lost_pages += n;
            self.stats.lost_queued = self.stats.lost_queued.saturating_sub(1);
        }
        let near = self.is_near(h);
        self.asks.push(Ask {
            ticket: self.number(ticket),
            tiles: h & TILE != 0,
            content: (a.key >> 32) as u32,
            near,
            what: if near { a.key as u32 ^ NEAR } else { a.key as u32 },
            first_page: a.first,
            pages: a.n,
            due_in: (a.need_at - now) as f32,
            px: if a.rank == SKY_HERE { SKY_HERE_PX } else { a.off.abs() },
        });
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Config, brain::Soft, sim::model::World};

    /// The short way must say the same as the full one, up to the last bit, where the answer turns.
    #[test]
    fn round_leads_match_the_full_test_at_the_wake_boundary() {
        let world = World::nine_kinds(1, 1, true, 650);
        for (view_first, fades) in [(false, &[0.0f32][..]), (true, &[0.0, 0.3, 2.0])] {
            let mut b = Brain::new(Config { view_first, ..Config::laptop() }, &world).unwrap();
            (b.top, b.pace) = (81.75, 81.75);
            b.stats.margin = 0.73;
            b.cfg.tile_lead_s = 0.0;
            let [page, tile] = b.round_leads().unwrap();
            for &behind in fades {
                (b.winners.behind, b.winners.fade) = (behind, (-behind).exp2());
                for soft in [Soft::NONE, Soft { land: [0.81, 1.25], models: [0.7, 0.5] }, Soft { land: [0.02, 1.25], models: [0.02, 0.5] }] {
                    (b.soft_load, b.soft_seen) = (soft, soft);
                    for ((reach, cap), until) in [(0.0, NO_CAP), (3.5, NO_CAP), (153.125, NO_CAP), (8192.0, NO_CAP), (730.0, 355.5)].iter().flat_map(|&r| [f32::NEG_INFINITY, -40.0, 0.5, 70.0].map(|u| (r, u))) {
                        for (seconds, lead) in [(b.cfg.lead_s, page), (b.cfg.tile_lead_s, tile)] {
                            for how in [[false, false], [false, true], [true, false], [true, true]] {
                                let full = |d| b.wanted(([d, d], until), [reach, cap, f32::MAX], seconds, how);
                                let edge = full(0.0).1;
                                for d in [edge.next_down().max(0.0), edge, edge.next_up(), 1.0e6] {
                                    let (want, slack) = full(d);
                                    let (quick, sleep) = b.round_wanted([d, until], [reach, cap], lead, how);
                                    assert_eq!((quick, sleep.to_bits()), (want, slack.to_bits()));
                                    // What nobody sees is never wanted sooner. Without `view_first` all counts as seen.
                                    let seen = b.round_wanted([d, until], [reach, cap], lead, [how[0], true]);
                                    assert!(!view_first || how[0] || seen.0 || (!quick && sleep >= seen.1));
                                }
                            }
                        }
                    }
                }
            }
            b.path[0] = 0.001;
            assert!(b.round_leads().is_none());
            b.path[0] = 0.0;
            b.cfg.lead_mul = 0.99;
            assert!(b.round_leads().is_none());
            b.cfg.lead_mul = 1.0;
            b.cfg.tile_lead_s = -0.1;
            assert!(b.round_leads().is_none());
            b.cfg.tile_lead_s = 1.0;
            b.seats.unlimited = false;
            assert!(b.round_leads().is_none());
        }
        let b = Brain::new(Config { winners: true, ..Config::laptop() }, &world).unwrap();
        assert!(b.round_leads().is_none(), "the card says what it saw");
    }

    /// Land that keeps its distance for what stands on it took no last shape of a model any more: each got a cap by the land's own distance,
    /// was wanted nowhere near, and everything that hung from it was missing for good.
    #[test]
    fn a_last_shape_stays_on_land_that_carries_something() {
        let world = World::nine_kinds(1, 1, true, 650);
        for copies_stay in [false, true] {
            let b = Brain::new(Config { copies_stay, ..Config::laptop() }, &world).unwrap();
            let k = ChildRef { tier: meta::MODEL, error: 1.0, group: 7, ..ChildRef::default() };
            let [plain, carries] = [NO_CAP, STAYS].map(|cap| b.reach_of(0, &k, 1000.0, cap).1);
            assert_eq!(plain, carries);
            assert_eq!(copies_stay, carries < 0.0, "a last shape has a cap of its own kind: {carries}");
        }
    }

    /// With all the sharpness that is asked for nobody goes without, nor ever without the last one, which is seen at any distance. In between
    /// the sharpest go first, and none that has gone comes back with less.
    #[test]
    fn only_where_textures_give_way_is_anything_too_sharp() {
        let reaches = [0.001, 0.1, 1.0, 10.0, 100.0, 1000.0, f32::MAX];
        let gone = |blur: f32| reaches.map(|r| is_too_sharp(r, blur));
        assert_eq!(gone(1.0), [false; 7]);
        let mut before = gone(1.0);
        for step in 1..=6 * 32 {
            let now = gone((-(step as f32) / 32.0).exp2());
            assert!(now.is_sorted_by(|a, b| a >= b) && now.iter().zip(before).all(|(n, b)| *n || !b) && !now[6], "{step}: {before:?}, then {now:?}");
            before = now;
        }
        assert!(before[3], "at the least sharpness only what is seen from far is left: {before:?}");
    }

    /// With `Config::sharp_fine` paving stays whole while pictures made for far off lose a step, and still nothing ever comes back with less.
    #[test]
    fn what_is_made_for_near_stays_sharp_until_the_store_is_far_too_small() {
        let steps = [(57.0, 16), (115.0, 4), (230.0, 1), (200.0, 16), (328.0, 16), (660.0, 16)];
        let at = |blur: f32, fine: f32| steps.map(|(reach, tiles)| sharp_to(reach, tiles, blur, fine));
        assert_eq!(at(1.0, 190.0), steps.map(|s| s.0));
        assert_eq!(at(0.169, 190.0)[..5], [57.0, 115.0, 190.0, 0.0, 0.0]);
        assert!(at(0.169, 190.0)[5] > 100.0);
        assert_eq!(at(0.169, 0.0)[..5], [0.0; 5]);
        assert_eq!(at(0.1, 190.0), at(0.1, 0.0));
        let mut before = at(1.0, 190.0);
        for step in 1..=6 * 32 {
            let now = at((-(step as f32) / 32.0).exp2(), 190.0);
            assert!(now.iter().zip(before).all(|(n, b)| *n <= b), "{step}: {before:?}, then {now:?}");
            before = now;
        }
    }
}
