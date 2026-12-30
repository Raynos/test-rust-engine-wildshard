//! The `.wslife` file: whatever lives and moves in a zone. It is a container as a `.wshard` is, with chunks of its own.
//! The engine knows bodies, movements, places, offers and talks, and nothing of who anybody is: distances, speeds,
//! words, looks and the shading of the bodies are all in here. See `docs/life-format.md`.
//!
//! All of it is checked in [`Life::read`] once, so that nothing after it needs checks.

mod body;
pub mod lite;

use crate::read::{Error, Known, Result, Root, slice};
use crate::types::{Header, chunk_flags, records};
use crate::{NONE, hash16};
use bytemuck::{Pod, Zeroable};
use std::ops::Range;

pub use body::{BOX, Body, CORNER, List, Moves, few};

pub const MAGIC: [u8; 8] = *b"WSLIFE1\n";
pub const MAJOR: u16 = 1;
/// How fine a body can be, the finest first.
pub const LEVELS: usize = 4;
/// A body has no more bones than one workgroup works out.
pub const MOST_BONES: u32 = 64;
/// No chunk is larger once it is unpacked.
const MOST: usize = 24 << 20;

pub mod tag {
    pub const SKEL: [u8; 4] = *b"SKEL";
    pub const BONE: [u8; 4] = *b"BONE";
    pub const FORM: [u8; 4] = *b"FORM";
    pub const LOOK: [u8; 4] = *b"LOOK";
    /// Corners, triangles and moments, as `body.rs` unpacks them.
    pub const BODY: [u8; 4] = *b"BODY";
    pub const MOVE: [u8; 4] = *b"MOVE";
    pub const SPOT: [u8; 4] = *b"SPOT";
    pub const WAYS: [u8; 4] = *b"WAYS";
    pub const WAYP: [u8; 4] = *b"WAYP";
    pub const PLAN: [u8; 4] = *b"PLAN";
    pub const ACTR: [u8; 4] = *b"ACTR";
    pub const MANN: [u8; 4] = *b"MANN";
    pub const TALK: [u8; 4] = *b"TALK";
    pub const PAGE: [u8; 4] = *b"PAGE";
    pub const ANSW: [u8; 4] = *b"ANSW";
    pub const COND: [u8; 4] = *b"COND";
    /// All words, one after another.
    pub const WORD: [u8; 4] = *b"WORD";
    /// The look of the talk box: a name, a tab, a value and a new line, again and again.
    pub const THEM: [u8; 4] = *b"THEM";
    /// The zone's own shading of its bodies.
    pub const WGSL: [u8; 4] = *b"WGSL";
    /// One WebP that all bodies share.
    pub const PICT: [u8; 4] = *b"PICT";
}
const KNOWN: &Known = &[
    (tag::SKEL, size_of::<Skeleton>()),
    (tag::BONE, size_of::<Bone>()),
    (tag::FORM, size_of::<Form>()),
    (tag::LOOK, size_of::<Look>()),
    (tag::BODY, 1),
    (tag::MOVE, size_of::<Move>()),
    (tag::SPOT, size_of::<Spot>()),
    (tag::WAYS, size_of::<Way>()),
    (tag::WAYP, size_of::<WayPoint>()),
    (tag::PLAN, size_of::<Leg>()),
    (tag::ACTR, size_of::<Actor>()),
    (tag::MANN, size_of::<Manner>()),
    (tag::TALK, size_of::<Talk>()),
    (tag::PAGE, size_of::<Page>()),
    (tag::ANSW, size_of::<Answer>()),
    (tag::COND, size_of::<Condition>()),
    (tag::WORD, 1),
    (tag::THEM, 1),
    (tag::WGSL, 1),
    (tag::PICT, 1),
];

pub mod leg_flags {
    /// Behind a door, say: nobody sees them.
    pub const HIDDEN: u32 = 1;
    /// The way is gone from its end to its beginning.
    pub const BACK: u32 = 2;
    /// The movement begins with the leg. Otherwise everybody is at a moment of their own.
    pub const TOGETHER: u32 = 4;
    /// They turn only to whoever speaks to them, not to everybody who comes near: they sit, say, and get up for a talk.
    pub const STAYS: u32 = 8;
}
pub mod move_flags {
    pub const LOOPS: u32 = 1;
}
/// `Condition::is`.
pub mod is {
    pub const EQUAL: u32 = 0;
    pub const NOT: u32 = 1;
    pub const LESS: u32 = 2;
    pub const MORE: u32 = 3;
}

/// The number of a fact or a bone, by its name: FNV-1a.
pub const fn named(name: &str) -> u32 {
    let (b, mut h, mut i) = (name.as_bytes(), 0x811c_9dc5u32, 0);
    while i < b.len() {
        h = (h ^ b[i] as u32).wrapping_mul(0x0100_0193);
        i += 1;
    }
    h
}

/// Where a word begins in `WORD`, and how many bytes it has.
pub type Word = [u32; 2];

records! {
    Skeleton = 16 { first_bone: u32, bones: u32, reserved: [u32; 2], }
    Bone = 24 {
        /// Where it turns, in the resting body.
        joint: [f32; 3],
        /// Counted from the skeleton's first, or NONE.
        parent: u32,
        /// [`named`], or 0: only the engine's layers ask for a bone by name.
        name: u32,
        reserved: u32,
    }
    /// A shape, at each of its levels.
    Form = 64 {
        skeleton: u32,
        /// Lists of `BODY`, the finest first. The same twice: there is no other.
        levels: [u32; LEVELS],
        /// Metres up to which each but the last is wanted, as one sees with the usual lens. The last stays until it is too small to see.
        until: [f32; 3],
        /// Metres from the ground to the top.
        tall: f32,
        /// All of it is within so many metres of its middle, whatever it does.
        round: f32,
        /// Metres at which the shade under it begins to go, and at which it is gone. 0 and 0: it has none.
        shade: [f32; 2],
        /// The sun's shadow gets room as for a person so many times larger: a beast reaches farther than anybody does.
        /// 0: as large as they are.
        shadow: f32,
        reserved: [u32; 3],
    }
    /// Numbers that the zone's own shading reads. Nobody else does.
    Look = 192 { p: [[f32; 4]; 12], }
    Move = 40 {
        name: Word,
        skeleton: u32,
        /// Its moments follow on those of the one before.
        moments: u32,
        flags: u32,
        seconds: f32,
        /// Metres a second that the feet go. 0: it stays where it is.
        speed: f32,
        reserved: [u32; 3],
    }
    Spot = 32 {
        /// In metres of the zone's cell.
        at: [f32; 3],
        yaw: f32,
        /// The mover it stands on, or NONE: the ground.
        parent: u32,
        /// How many can be there at once.
        seats: u32,
        reserved: [u32; 2],
    }
    Way = 16 { first_point: u32, points: u32, parent: u32, reserved: u32, }
    WayPoint = 20 {
        at: [f32; 3],
        /// Where one looks from here to the next one.
        yaw: f32,
        /// The part of the whole time that is gone here: 0 at the first, 1 at the last.
        part: f32,
    }
    /// One after another, and then from the first again.
    Leg = 24 {
        /// A spot, or a way if `on_way` is 1.
        place: u32,
        on_way: u32,
        does: u32,
        seconds: f32,
        flags: u32,
        reserved: u32,
    }
    Actor = 80 {
        id: Word,
        name: Word,
        role: Word,
        form: u32,
        look: u32,
        /// So large against the form.
        size: f32,
        first_leg: u32,
        legs: u32,
        /// Seconds into the round when the world began.
        ahead: f32,
        manner: u32,
        /// What they say, or NONE.
        talk: u32,
        /// What they do while they talk.
        talks: u32,
        reserved: [u32; 5],
    }
    /// How somebody takes notice of a player. Metres and seconds; 0 metres: never.
    Manner = 48 {
        /// The word on the key: "Talk".
        word: Word,
        /// How near one has to be for that.
        reach: f32,
        /// They turn to whoever is so near, while they stand.
        notices: f32,
        /// The talk is over when one is farther away.
        leaves: f32,
        /// How fast they turn to a player and go over into talking: the part of what is left, a second.
        ease: f32,
        /// Seconds of a turn into the next leg.
        turns: f32,
        /// Whoever was held up goes so much faster than the clock: 0.35 is a third more.
        hurries: f32,
        /// Metres over the soles that one looks at, and at which the key's word stands.
        eyes: f32,
        hint: f32,
        reserved: [u32; 2],
    }
    /// The first of its pages whose conditions hold is said first.
    Talk = 16 { first_page: u32, pages: u32, reserved: [u32; 2], }
    Page = 48 {
        says: Word,
        /// The name of its recording. Empty: nobody has spoken it.
        sound: Word,
        /// A movement of its own, or NONE.
        does: u32,
        /// The page after it, counted from the talk's first, or NONE: it is over. Not asked if it has answers.
        next: u32,
        first_answer: u32,
        answers: u32,
        first_condition: u32,
        conditions: u32,
        /// Who says it, if it isn't the one whom the talk is with.
        by: Word,
    }
    Answer = 24 {
        says: Word,
        next: u32,
        first_condition: u32,
        conditions: u32,
        reserved: u32,
    }
    /// All of a page's have to hold.
    Condition = 16 {
        /// [`named`].
        fact: u32,
        is: u32,
        value: f32,
        /// Not the fact itself is compared, but what is left of it after so many. 0: the fact itself.
        of: u32,
    }
}
impl Form {
    /// The size of a person whose shadow needs as much room as that of somebody of this form, who is so large.
    pub fn shadow_of(&self, size: f32) -> f32 {
        if self.shadow > 0.0 { size * self.shadow } else { size }
    }
    /// Whether they throw a shadow of the sun at all. 0 is the usual room, so a file that wants none says next to none.
    pub fn throws(&self) -> bool {
        self.shadow == 0.0 || self.shadow >= 0.01
    }
}
impl Condition {
    /// Whether it holds while the fact is `v`.
    pub fn holds(&self, v: f32) -> bool {
        let v = if self.of > 0 { v.rem_euclid(self.of as f32) } else { v };
        match self.is {
            is::EQUAL => v == self.value,
            is::NOT => v != self.value,
            is::LESS => v < self.value,
            _ => v > self.value,
        }
    }
}

/// All of a file but what only the card wants.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Life {
    pub skeletons: Vec<Skeleton>,
    pub bones: Vec<Bone>,
    pub forms: Vec<Form>,
    pub looks: Vec<Look>,
    pub moves: Vec<Move>,
    /// By movement: which of all moments is its first.
    pub firsts: Vec<u32>,
    pub spots: Vec<Spot>,
    pub ways: Vec<Way>,
    pub points: Vec<WayPoint>,
    pub legs: Vec<Leg>,
    pub actors: Vec<Actor>,
    pub manners: Vec<Manner>,
    pub talks: Vec<Talk>,
    pub pages: Vec<Page>,
    pub answers: Vec<Answer>,
    pub conditions: Vec<Condition>,
    pub words: String,
    pub theme: String,
}
/// What only the card wants.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Shown {
    pub body: Body,
    pub code: String,
    /// A WebP.
    pub picture: Vec<u8>,
}

/// A chunk's records, unpacked.
pub(crate) fn list<T: Pod>(root: &Root, tag: [u8; 4], file: &[u8]) -> Result<Vec<T>> {
    let Some(c) = root.find(tag, 0) else {
        return Ok(Vec::new());
    };
    let stored = slice(file, c.offset.get(), c.len as u64, "chunk")?;
    if hash16(stored) != c.hash {
        return Err(Error::Hash("chunk"));
    }
    let raw = c.count as usize * size_of::<T>();
    if c.stride as usize != size_of::<T>() || raw > MOST {
        return Err(Error::Bad("chunk record size"));
    }
    if c.flags & chunk_flags::PACKED == 0 {
        return Ok(records_of(stored));
    }
    let mut out = vec![0; raw];
    let n = ruzstd::decoding::FrameDecoder::new().decode_all(stored, &mut out);
    match n {
        Ok(n) if n == raw => Ok(records_of(&out)),
        _ => Err(Error::Decode("chunk")),
    }
}
/// Bytes may lie anywhere, and records may not.
fn records_of<T: Pod>(bytes: &[u8]) -> Vec<T> {
    let one = bytemuck::pod_read_unaligned;
    bytes.chunks_exact(size_of::<T>()).map(one).collect()
}
fn text(root: &Root, tag: [u8; 4], file: &[u8]) -> Result<String> {
    String::from_utf8(list(root, tag, file)?).map_err(|_| Error::Bad("text"))
}

/// `many` from `first` on, if there are so many.
pub(crate) fn run(first: u32, many: u32, all: usize, what: &'static str) -> Result<Range<usize>> {
    let end = first.checked_add(many).filter(|&e| e as usize <= all);
    end.map(|e| first as usize..e as usize).ok_or(Error::Bad(what))
}
pub(crate) fn sound(is: bool, what: &'static str) -> Result<()> {
    is.then_some(()).ok_or(Error::Bad(what))
}
fn finite(v: &[f32]) -> bool {
    v.iter().all(|v| v.is_finite())
}
/// No number there is less than none.
fn some(v: &[f32]) -> bool {
    v.iter().all(|&v| v.is_finite() && v >= 0.0)
}

impl Life {
    pub fn read(file: &[u8]) -> Result<(Self, Shown)> {
        Self::with(file, |raw, moves| Ok((Body::unpack(&raw, moves, None)?, ()))).map(|(life, shown, ())| (life, shown))
    }
    /// The same for a page: its movements wait until the card takes them.
    pub fn open(file: &[u8]) -> Result<(Self, Shown, Moves<Vec<u8>>)> {
        Self::with(file, |raw, moves| Body::open(raw, moves, None))
    }
    /// All but the bodies, for whoever gets those from another worker: `Moves::parted`.
    pub fn without_bodies(file: &[u8]) -> Result<(Self, Shown)> {
        let root = Root::open(file, MAGIC, MAJOR, KNOWN)?;
        let shown = Shown { code: text(&root, tag::WGSL, file)?, picture: list(&root, tag::PICT, file)?, ..Shown::default() };
        Ok((Self::tables(&root, file)?, shown))
    }
    fn with<T>(file: &[u8], unpack: impl FnOnce(Vec<u8>, &[(u32, u32)]) -> Result<(Body, T)>) -> Result<(Self, Shown, T)> {
        let root = Root::open(file, MAGIC, MAJOR, KNOWN)?;
        let f = file;
        let life = Self::tables(&root, f)?;
        let (body, moves) = unpack(list(&root, tag::BODY, f)?, &life.moments())?;
        let has = |l: &u32| (*l as usize) < body.lists.len();
        let whole = life.forms.iter().all(|f| f.levels.iter().all(has));
        sound(whole, "a form's level")?;
        let shown = Shown {
            body,
            code: text(&root, tag::WGSL, f)?,
            picture: list(&root, tag::PICT, f)?,
        };
        Ok((life, shown, moves))
    }
    /// How many moments each movement has, and how many bones.
    pub fn moments(&self) -> Vec<(u32, u32)> {
        let bones = |m: &Move| self.skeletons[m.skeleton as usize].bones;
        self.moves.iter().map(|m| (m.moments, bones(m))).collect()
    }
    /// All but what only the card wants.
    fn tables(root: &Root, f: &[u8]) -> Result<Self> {
        let life = Self {
            skeletons: list(root, tag::SKEL, f)?,
            bones: list(root, tag::BONE, f)?,
            forms: list(root, tag::FORM, f)?,
            looks: list(root, tag::LOOK, f)?,
            moves: list(root, tag::MOVE, f)?,
            firsts: Vec::new(),
            spots: list(root, tag::SPOT, f)?,
            ways: list(root, tag::WAYS, f)?,
            points: list(root, tag::WAYP, f)?,
            legs: list(root, tag::PLAN, f)?,
            actors: list(root, tag::ACTR, f)?,
            manners: list(root, tag::MANN, f)?,
            talks: list(root, tag::TALK, f)?,
            pages: list(root, tag::PAGE, f)?,
            answers: list(root, tag::ANSW, f)?,
            conditions: list(root, tag::COND, f)?,
            words: text(root, tag::WORD, f)?,
            theme: text(root, tag::THEM, f)?,
        };
        life.checked()
    }
    /// Everything that one points at is there.
    fn checked(mut self) -> Result<Self> {
        let word = |w: Word| {
            let own = run(w[0], w[1], self.words.len(), "a word")?;
            self.words.get(own).map(|_| ()).ok_or(Error::Bad("a word"))
        };
        for s in &self.skeletons {
            let own = &self.bones[run(s.first_bone, s.bones, self.bones.len(), "a skeleton")?];
            sound((1..=MOST_BONES).contains(&s.bones), "a skeleton")?;
            // A bone comes after its parent, so that one walk through them is enough.
            let after = |(i, b): (usize, &Bone)| b.parent == NONE || (b.parent as usize) < i;
            sound(own.iter().enumerate().all(after), "a bone's parent")?;
            sound(own.iter().all(|b| finite(&b.joint)), "a bone")?;
        }
        for f in &self.forms {
            let rises = f.until.is_sorted();
            sound(some(&f.until) && rises && some(&f.shade), "a form")?;
            sound(some(&[f.tall, f.round, f.shadow]) && f.tall > 0.0, "a form")?;
            sound((f.skeleton as usize) < self.skeletons.len(), "a form")?;
        }
        sound(self.looks.iter().all(|l| finite(l.p.as_flattened())), "a look")?;
        let mut all = 0u32;
        for m in &self.moves {
            word(m.name)?;
            let is = m.moments > 0 && m.seconds > 0.0 && some(&[m.seconds, m.speed]);
            sound(is && (m.skeleton as usize) < self.skeletons.len(), "a movement")?;
            self.firsts.push(all);
            all = all.checked_add(m.moments).ok_or(Error::Bad("a movement"))?;
        }
        for s in &self.spots {
            sound(finite(&s.at) && s.yaw.is_finite() && s.seats > 0, "a spot")?;
        }
        for w in &self.ways {
            let own = &self.points[run(w.first_point, w.points, self.points.len(), "a way")?];
            let whole = own.first().is_some_and(|p| p.part == 0.0) && own.last().is_some_and(|p| p.part == 1.0);
            sound(own.len() > 1 && whole && own.is_sorted_by(|a, b| a.part < b.part), "a way")?;
            sound(own.iter().all(|p| finite(&p.at) && p.yaw.is_finite()), "a way")?;
        }
        for l in &self.legs {
            let places = if l.on_way == 1 { self.ways.len() } else { self.spots.len() };
            sound((l.place as usize) < places && l.on_way < 2, "a leg's place")?;
            sound(l.seconds.is_finite() && l.seconds > 0.0, "a leg")?;
        }
        for m in &self.manners {
            word(m.word)?;
            let n = [m.reach, m.notices, m.leaves, m.ease, m.turns, m.hurries, m.eyes, m.hint];
            sound(some(&n), "a manner")?;
        }
        for t in &self.talks {
            let own = &self.pages[run(t.first_page, t.pages, self.pages.len(), "a talk")?];
            sound(!own.is_empty(), "a talk")?;
            let there = |next: u32| next == NONE || next < t.pages;
            for p in own {
                let answers = &self.answers[run(p.first_answer, p.answers, self.answers.len(), "an answer")?];
                sound(there(p.next) && answers.iter().all(|a| there(a.next)), "a page")?;
            }
        }
        let conditions = self.conditions.len();
        for p in &self.pages {
            word(p.says)?;
            word(p.sound)?;
            word(p.by)?;
            run(p.first_condition, p.conditions, conditions, "a condition")?;
            sound(p.does == NONE || (p.does as usize) < self.moves.len(), "a page")?;
        }
        for a in &self.answers {
            word(a.says)?;
            run(a.first_condition, a.conditions, conditions, "a condition")?;
        }
        let can = |c: &Condition| c.of == 0 || (0.0..c.of as f32).contains(&c.value);
        let known = |c: &Condition| c.is <= is::MORE && c.value.is_finite() && can(c);
        sound(self.conditions.iter().all(known), "a condition")?;
        for a in &self.actors {
            for w in [a.id, a.name, a.role] {
                word(w)?;
            }
            let legs = &self.legs[run(a.first_leg, a.legs, self.legs.len(), "a plan")?];
            let form = self.forms.get(a.form as usize).ok_or(Error::Bad("an actor's form"))?;
            sound((a.look as usize) < self.looks.len(), "an actor's look")?;
            sound((a.manner as usize) < self.manners.len(), "an actor's manner")?;
            sound(a.talk == NONE || (a.talk as usize) < self.talks.len(), "an actor's talk")?;
            sound(a.size.is_finite() && a.size > 0.0 && a.ahead.is_finite(), "an actor")?;
            // Whatever they do is made for bones like theirs.
            let can = |m: u32| self.moves.get(m as usize).is_some_and(|m| m.skeleton == form.skeleton);
            sound(!legs.is_empty() && legs.iter().all(|l| can(l.does)) && can(a.talks), "a plan")?;
        }
        Ok(self)
    }

    /// Words were checked, so this can't fail.
    pub fn word(&self, w: Word) -> &str {
        let from = w[0] as usize;
        self.words.get(from..from + w[1] as usize).unwrap_or_default()
    }
    pub fn legs_of(&self, a: &Actor) -> &[Leg] {
        &self.legs[a.first_leg as usize..][..a.legs as usize]
    }
    pub fn points_of(&self, way: u32) -> &[WayPoint] {
        let w = &self.ways[way as usize];
        &self.points[w.first_point as usize..][..w.points as usize]
    }
}

/// A chunk as it is written. `packed`: `bytes` are packed with zstd already.
pub struct Part {
    pub tag: [u8; 4],
    pub count: u32,
    pub packed: bool,
    pub bytes: Vec<u8>,
}
/// The whole file. It is read again before anybody gets it.
pub fn write(parts: &[Part]) -> Result<Vec<u8>> {
    let out = container(MAGIC, MAJOR, KNOWN, parts)?;
    Life::read(&out)?;
    Ok(out)
}
/// Header, table and chunks, one after another as they are given. Those with nothing in them are left out.
pub(crate) fn container(magic: [u8; 8], major: u16, known: &Known, parts: &[Part]) -> Result<Vec<u8>> {
    use crate::types::{ChunkEntry, U64};
    let parts: Vec<_> = parts.iter().filter(|p| p.count > 0).collect();
    let root_len = size_of::<Header>() + parts.len() * size_of::<ChunkEntry>();
    let mut at = root_len as u64;
    let mut table = Vec::new();
    for p in &parts {
        at = at.next_multiple_of(16);
        let is = known.iter().find(|k| k.0 == p.tag);
        table.push(ChunkEntry {
            tag: p.tag,
            flags: chunk_flags::REQUIRED | if p.packed { chunk_flags::PACKED } else { 0 },
            offset: U64::new(at),
            len: p.bytes.len() as u32,
            count: p.count,
            stride: is.ok_or(Error::UnknownChunk(p.tag))?.1 as u32,
            hash: hash16(&p.bytes),
            ..Default::default()
        });
        at += p.bytes.len() as u64;
    }
    let mut head = Header {
        magic,
        major,
        root_len: root_len as u32,
        file_len: U64::new(at),
        chunk_count: parts.len() as u32,
        ..Default::default()
    };
    let table: &[u8] = bytemuck::cast_slice(&table);
    head.root_hash = crate::read::root_hash(bytemuck::bytes_of(&head), table);
    let mut out = [bytemuck::bytes_of(&head), table].concat();
    for p in &parts {
        out.resize(out.len().next_multiple_of(16), 0);
        out.extend(&p.bytes);
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn part<T: Pod>(tag: [u8; 4], list: &[T]) -> Part {
        let bytes = bytemuck::cast_slice(list).to_vec();
        Part { tag, count: list.len() as u32, packed: false, bytes }
    }
    /// Somebody of one bone, who stands, walks and says two things.
    fn small() -> Vec<Part> {
        let bone = Bone { parent: NONE, ..Default::default() };
        let form = Form { until: [1., 2., 3.], tall: 1.0, round: 1.0, ..Default::default() };
        let act = |speed| Move { moments: 2, seconds: 1.0, speed, ..Default::default() };
        let point = |x, part| WayPoint { at: [x, 0., 0.], yaw: 0.0, part };
        let leg = |on_way| Leg { on_way, does: on_way, seconds: 4.0, ..Default::default() };
        let actor = Actor { legs: 2, size: 1.0, name: [5, 4], ..Default::default() };
        let page = |next| Page { says: [0, 5], next, does: NONE, ..Default::default() };
        vec![
            part(tag::SKEL, &[Skeleton { bones: 1, ..Default::default() }]),
            part(tag::BONE, &[bone]),
            part(tag::FORM, &[form]),
            part(tag::LOOK, &[Look::default()]),
            part(tag::MOVE, &[act(0.0), act(1.0)]),
            part(tag::SPOT, &[Spot { seats: 1, parent: NONE, ..Default::default() }]),
            part(tag::WAYS, &[Way { points: 2, parent: NONE, ..Default::default() }]),
            part(tag::WAYP, &[point(0.0, 0.0), point(4.0, 1.0)]),
            part(tag::PLAN, &[leg(0), leg(1)]),
            part(tag::ACTR, &[actor]),
            part(tag::MANN, &[Manner::default()]),
            part(tag::TALK, &[Talk { pages: 2, ..Default::default() }]),
            part(tag::PAGE, &[page(1), page(NONE)]),
            part(tag::WORD, b"HelloDora"),
        ]
    }
    fn whole(parts: &[Part]) -> Result<Vec<u8>> {
        // The tables alone: there is no body to unpack.
        match write(parts) {
            Err(Error::Short("bodies")) => Ok(Vec::new()),
            other => other,
        }
    }
    #[test]
    fn what_fits_together_is_read() {
        assert_eq!(whole(&small()), Ok(Vec::new()));
        assert_eq!(whole(&[]), Ok(Vec::new()));
    }
    #[test]
    fn whatever_points_at_nothing_is_refused() {
        let wrong = |tag: [u8; 4], at: usize, to: u32| {
            let mut parts = small();
            let own = parts.iter_mut().find(|p| p.tag == tag).unwrap();
            own.bytes[at..at + 4].copy_from_slice(&to.to_le_bytes());
            assert!(matches!(whole(&parts), Err(Error::Bad(_))), "{} at {at}", tag.escape_ascii());
        };
        for at in [24, 28, 32, 36, 44, 52, 56] {
            wrong(tag::ACTR, at, 0x7fc0_0000);
        }
        for at in [0, 4, 8, 12] {
            wrong(tag::PLAN, at, 0x7fc0_0000);
        }
        // A bone before its parent, no moment, words beyond the end, a page after the last, a way without its end.
        wrong(tag::BONE, 12, 0);
        wrong(tag::MOVE, 12, 0);
        wrong(tag::PAGE, 4, 99);
        wrong(tag::PAGE, 20, 2);
        wrong(tag::WAYP, 36, 0);
        wrong(tag::SKEL, 4, 65);
        // A shadow of no size, and of less than none.
        wrong(tag::FORM, 48, 0x7fc0_0000);
        wrong(tag::FORM, 48, (-1.0f32).to_bits());
    }
    #[test]
    fn only_a_beast_has_a_larger_room_for_its_shadow() {
        let (person, beast) = (Form::default(), Form { shadow: 1.5, ..Default::default() });
        for size in [0.64, 0.97, 1.0, 1.1] {
            assert_eq!(person.shadow_of(size).to_bits(), size.to_bits());
            assert_eq!(beast.shadow_of(size), size * 1.5);
        }
        // As the people of a crowded market have it.
        let none = Form { shadow: 0.0001, ..Default::default() };
        assert!(person.throws() && beast.throws() && !none.throws());
    }
    #[test]
    fn another_kind_of_file_is_not_taken_for_this_one() {
        assert_eq!(Life::read(b"WSHARD2\n12345678"), Err(Error::Magic));
        assert_eq!(Life::read(&[]), Err(Error::Short("header")));
    }
}
