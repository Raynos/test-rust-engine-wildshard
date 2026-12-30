//! Checks that the picture is whole. They look at the imitation GPU, not at the brain's own
//! notes, so a mistake in the brain can't hide itself.

use crate::brain::{BLOCK_RECORD, BLOCK_TRIS, Brain, COPIES, DrawEntry, EASING, FIXED, GROW_WAY, NEAR_LACKS, NO_CAP, NO_SLOT, Node, ON, PAGE, SUPER_RECORD, UNSEEN, USED, ZONE_RECORD, ZONE_TRIS, key};
use crate::layout::mix;
use crate::meta::{ChildRef, MODEL, NEAR};
use crate::seats::{Needing, RUNGS, tighter};
use crate::pool::State;
use crate::pos::{Box3, WorldPos, box_dist, len, scale};
use crate::runs::Walk;
use crate::view::{PerView, Views};
use crate::sim::host::{Gpu, Held};
use crate::sim::model::{COPIES_TO, RECORD_TIER, World};
use std::collections::HashMap;

/// One drawn piece of a zone's line, and the group it belongs to.
#[derive(Clone, Copy, Debug)]
struct Piece {
    lo: f64,
    hi: f64,
    group: (f64, f64),
    tier: u8,
    morph: u16,
}

impl Piece {
    /// How far off its true place this group draws the edge point at `u`. A group's own
    /// border never moves. A point inside it does, until the group has fully slid.
    fn offset(&self, u: f64) -> f32 {
        if u == self.group.0 || u == self.group.1 {
            return 0.0;
        }
        let height = 1.0 + (mix(u.to_bits() ^ u64::from(self.tier)) % 100) as f32;
        height * (1.0 - f32::from(self.morph) / 65_535.0)
    }
}

/// Reused between checks.
#[derive(Default)]
pub struct Checker {
    pieces: Vec<Vec<Piece>>,
    records: Vec<Option<DrawEntry>>,
    covered: Vec<u8>,
    /// By zone and group of a real file: pages drawn, morph, bits hidden in all of them.
    real: HashMap<(u16, u32), (u8, u16, u32)>,
}

impl Checker {
    /// Every zone must be covered exactly once, with no crack where two pieces meet.
    pub fn picture(&mut self, brain: &Brain, gpu: &Gpu, world: &World) -> Result<(), String> {
        if gpu.overwrites > 0 {
            return Err(format!("{} slots overwritten while in use", gpu.overwrites));
        }
        for (&tile, &slot) in &gpu.tile_table {
            if slot == NO_SLOT {
                if !gpu.whole.contains(&tile) {
                    return Err(format!("tile {tile:?} of a whole picture is said to be there and isn't"));
                }
                continue;
            }
            let holds = gpu.tile_slots[slot as usize];
            if holds != Some(tile) {
                return Err(format!("tile {tile:?} should be in slot {slot}, which holds {holds:?}"));
            }
        }
        // Every page of a shape knows its near page, or that it lacks one, and nothing else does.
        let mut tied = 0;
        for (id, shape) in brain.pages.assets.iter().enumerate().filter(|(_, a)| a.state == State::Live && a.key as u32 & NEAR == 0) {
            let Some((_, t)) = brain.near_ref(id as u32) else { continue };
            let near = brain.pages.table.get(shape.key ^ u64::from(NEAR)).map(|i| &brain.pages.assets[i as usize]);
            let near = near.filter(|a| a.state == State::Live);
            for (part, i) in (0..shape.n).filter(|i| t.tiles >> (16 + i) & 1 == 1).enumerate() {
                let slot = shape.slots[usize::from(i)];
                let (has, should) = (gpu.near[slot as usize], near.map_or(NEAR_LACKS, |a| a.slots[part]));
                if has != should {
                    return Err(format!("slot {slot} has near page {has}, not {should}"));
                }
                let want = Held { content: (shape.key >> 32) as u32, group: shape.key as u32 | NEAR, part: part as u8, full: true };
                if should != NEAR_LACKS && gpu.slots[should as usize] != want {
                    return Err(format!("near page {should} holds {:?} and not {want:?}", gpu.slots[should as usize]));
                }
                tied += 1;
            }
        }
        let all = gpu.near.iter().filter(|&&s| s != NO_SLOT).count();
        if all != tied {
            return Err(format!("{all} slots have near pages, but {tied} should"));
        }
        let n = world.places.len();
        self.pieces.resize(n, Vec::new());
        self.pieces.iter_mut().for_each(Vec::clear);
        self.records.clear();
        self.records.resize(n, None);
        self.covered.clear();
        self.covered.resize(n, 0);
        self.real.clear();
        for (i, (mine, theirs)) in gpu.entries.iter().zip(brain.entries()).enumerate() {
            if mine != theirs {
                return Err(format!("entry {i} changed without being listed: GPU has {mine:?}, brain has {theirs:?}"));
            }
        }
        for e in gpu.entries.iter().filter(|e| e.slot != NO_SLOT) {
            let c = usize::from(e.cell);
            match e.kind {
                SUPER_RECORD => {
                    for &b in &brain.super_blocks[c] {
                        self.block(brain, (b - brain.supers) as usize);
                    }
                }
                BLOCK_RECORD => self.block(brain, c),
                ZONE_RECORD => self.pieces[c].push(Piece { lo: 0.0, hi: 1.0, group: (0.0, 1.0), tier: RECORD_TIER, morph: e.morph }),
                PAGE => self.page(e, gpu, world)?,
                k => return Err(format!("unknown kind {k}")),
            }
        }
        self.real_groups(world)?;
        for c in 0..n {
            let p = &mut self.pieces[c];
            if self.covered[c] > 0 {
                if self.covered[c] > 1 || !p.is_empty() {
                    return Err(format!("zone {c} is drawn by a block and again by itself"));
                }
                continue;
            }
            p.sort_by(|a, b| a.lo.total_cmp(&b.lo));
            let ends = p.first().zip(p.last());
            if ends.is_none_or(|(a, b)| a.lo != 0.0 || b.hi != 1.0) {
                return Err(format!("hole in zone {c}: {} pieces, ends {ends:?}", p.len()));
            }
            for w in p.windows(2) {
                let (a, b) = (w[0], w[1]);
                if a.hi != b.lo {
                    let what = if a.hi < b.lo { "hole" } else { "drawn twice" };
                    return Err(format!("{what} in zone {c}: {a:?} then {b:?}"));
                }
                let (x, y) = (a.offset(a.hi), b.offset(b.lo));
                if (x - y).abs() > 1.0e-3 {
                    return Err(format!("crack of {} in zone {c}: {a:?} then {b:?}", (x - y).abs()));
                }
            }
        }
        Ok(())
    }

    /// The file's own rule, which its cook proves leaves no crack or hole: a group is drawn
    /// whole, only over fully slid coarser groups, and each of them hides what it replaces.
    fn real_groups(&self, world: &World) -> Result<(), String> {
        for (&(cell, group), &(pages, _, hidden)) in &self.real {
            let Some(r) = world.zones[world.places[usize::from(cell)].content as usize].real else { continue };
            let z = &world.real[r as usize];
            let bad = |why: &str| Err(format!("zone {cell}, group {group}: {why}"));
            if pages != z.group_pages[group as usize] {
                return bad("only part of it is drawn");
            }
            for &p in &z.parents[group as usize] {
                let bit = z.kids(p).iter().position(|k| k.group == group).unwrap_or(32);
                match self.real.get(&(cell, p)) {
                    None => return bad("drawn without a coarser group"),
                    Some(&(_, morph, _)) if morph != u16::MAX => return bad("drawn over a sliding group"),
                    Some(&(_, _, h)) if h >> bit & 1 == 0 => return bad("drawn twice"),
                    _ => {}
                }
            }
            for (bit, k) in z.kids(group).iter().enumerate() {
                if hidden >> bit & 1 == 1 && !self.real.contains_key(&(cell, k.group)) {
                    return bad("hole where a finer group should be");
                }
            }
        }
        Ok(())
    }

    fn block(&mut self, brain: &Brain, b: usize) {
        for &c in &brain.members[b] {
            self.covered[c as usize] += 1;
        }
    }

    fn page(&mut self, e: &DrawEntry, gpu: &Gpu, world: &World) -> Result<(), String> {
        let c = usize::from(e.cell);
        let content = world.places[c].content;
        let zone = &world.zones[content as usize];
        let h = gpu.slots[e.slot as usize];
        if !h.full || h.content != content {
            return Err(format!("zone {c} (file {content}) draws slot {}, which holds {h:?}", e.slot));
        }
        let copies = zone.real.is_none() && zone.place_of(h.group).0 <= COPIES_TO;
        // The made-up steps up to the sixth are less than a metre wrong.
        let what = match h.group {
            _ if copies => Needing::Models,
            g if zone.real.is_none() && zone.place_of(g).0 <= 5 => Needing::Tables,
            _ => Needing::File,
        };
        for (rung, seats) in what.rungs().iter().map(|&k| (k, &gpu.seats[k])).filter(|(_, s)| !s.is_empty()) {
            let seat = gpu.seat_of.get(&(content, rung as u8));
            if seat.is_none_or(|&s| seats[s as usize].0 != content) {
                return Err(format!("zone {c} (file {content}) is drawn without its tables of rung {rung}: seat {seat:?}"));
            }
        }
        if let Some(r) = zone.real {
            let g = self.real.entry((e.cell, h.group)).or_insert((0, e.morph, e.hidden));
            if (g.1, g.2) != (e.morph, e.hidden) {
                return Err(format!("zone {c}: pages of group {} disagree", h.group));
            }
            g.0 += 1;
            // The top group stands for the whole zone; `real_groups` checks the rest.
            if h.group == world.real[r as usize].info.top.group && h.part == 0 {
                self.pieces[c].push(Piece { lo: 0.0, hi: 1.0, group: (0.0, 1.0), tier: 0, morph: e.morph });
            }
            return Ok(());
        }
        let (t, i) = zone.place_of(h.group);
        let group = zone.stretch(t, i);
        let pages = if h.group == 0 { f64::from(zone.top_pages) } else { 1.0 };
        let part = f64::from(h.part);
        let (lo, hi) = (group.0 + (group.1 - group.0) * part / pages, group.0 + (group.1 - group.0) * (part + 1.0) / pages);
        let mut add = |lo: f64, hi: f64| {
            if lo < hi {
                self.pieces[c].push(Piece { lo, hi, group, tier: t as u8, morph: e.morph });
            }
        };
        if t == 0 {
            add(lo, hi);
        } else {
            for (bit, k) in zone.overlapping(t, i, t - 1).enumerate() {
                if e.hidden >> bit & 1 == 0 {
                    let k = zone.stretch(t - 1, k);
                    add(k.0.max(lo), k.1.min(hi));
                }
            }
        }
        Ok(())
    }
}

/// The brain's own books must balance.
pub fn books(b: &Brain) -> Result<(), String> {
    for (id, n) in b.nodes.iter().enumerate() {
        if n.is(USED) != (b.occupied[id / 64] >> (id % 64) & 1 != 0) {
            return Err(format!("node {id} missing or extra in occupied set"));
        }
    }
    let mut refs = vec![0u32; b.pages.assets.len()];
    let mut tile_refs = 0u32;
    for (id, n) in b.nodes.iter().enumerate().filter(|(_, n)| n.is(USED)) {
        let bad = |why: &str| Err(format!("node {id} of step {}, zone {}, group {}: {why}", n.tier, n.cell, n.group));
        if n.is(EASING) != (b.easing.get(n.ease_at as usize) == Some(&(id as u32)) && n.ease_at != u32::MAX && n.is(EASING)) {
            return bad("easing list is wrong");
        }
        if n.kids_on & !n.kids != 0 {
            return bad("a finer group is on but unknown");
        }
        if n.kids_on != 0 && !(n.is(ON) && n.w == 1.0) {
            return bad("replaced while off or not settled");
        }
        if !n.is(FIXED) {
            let a = &b.pages.assets[n.asset as usize];
            refs[n.asset as usize] += 1;
            tile_refs += n.tex_on.count();
            if n.is(ON) && a.state != State::Live {
                return bad("on, but its pages aren't loaded");
            }
            if a.key != u64::from(b.places[n.cell as usize].content) << 32 | u64::from(n.group) {
                return bad("points at someone else's pages");
            }
        }
        if n.is(ON) && n.linked != n.need && !(b.cfg.copies_stay && n.linked > 0 && n.is(crate::brain::COPIES)) {
            return bad("on without knowing all its coarser groups");
        }
        for &p in n.parents() {
            let q = &b.nodes[(p >> 5) as usize];
            if !q.is(USED) || q.kids >> (p & 31) & 1 == 0 {
                return bad("a coarser group it depends on was dropped");
            }
            if n.is(ON) != (q.kids_on >> (p & 31) & 1 == 1) {
                return bad("a coarser group disagrees about whether it is on");
            }
        }
    }
    for (what, pool) in [("page", &b.pages), ("tile", &b.tiles)] {
        let (mut needed, mut spare, mut slots) = (0, 0, 0);
        for (i, a) in pool.assets.iter().enumerate().filter(|(_, a)| a.state != State::Free) {
            let near = what == "page" && a.key as u32 & NEAR != 0;
            if what == "page" && !near && a.refs != refs[i] {
                return Err(format!("page group {i} counts {} users, has {}", a.refs, refs[i]));
            }
            if what == "tile" || near {
                tile_refs -= a.refs;
            }
            if a.refs > 0 { needed += a.places() } else { spare += a.places() }
            slots += a.placed() as usize;
        }
        if what == "page" {
            needed += b.far_shape_pages();
            slots += b.far_shape_pages() as usize;
        }
        if (needed, spare) != (pool.needed, pool.spare) {
            return Err(format!("{what}s: needed {needed} and spare {spare}, but counted {} and {}", pool.needed, pool.spare));
        }
        let all = if what == "page" { b.cfg.page_slots } else { b.cfg.tile_slots } as usize;
        if slots + pool.slots.free() + pool.slots.waiting() + pool.slots.closed() != all {
            return Err(format!("{what} slots leaked: {slots} used, {} free, {} waiting", pool.slots.free(), pool.slots.waiting()));
        }
    }
    blocks(b)?;
    let mut drawn = vec![[0u32; RUNGS]; b.zones.len()];
    for n in b.nodes.iter().filter(|n| n.is(ON) && !n.is(FIXED)) {
        let d = &mut drawn[b.places[n.cell as usize].content as usize];
        n.needing().rungs().iter().for_each(|&k| d[k] += 1);
    }
    b.seats.check(&drawn)?;
    if tile_refs != 0 {
        return Err(format!("texture users don't add up: {tile_refs} over"));
    }
    Ok(())
}

/// With packed pages: every block counted again from the tickets, the assets and the slots.
fn blocks(b: &Brain) -> Result<(), String> {
    let Some(l) = &b.pages.slots.blocks else { return Ok(()) };
    let sum = |s: &[u8]| s.iter().map(|&n| u32::from(n)).sum::<u32>();
    let (tickets, slots) = (l.ticket.iter().map(|t| sum(t)).sum::<u32>(), sum(&l.slot));
    if l.resident != slots { return Err(format!("{} resident blocks, counted {slots}", l.resident)); }
    if l.free + tickets + slots != l.capacity {
        return Err(format!("blocks leaked: {} free, {tickets} promised, {slots} in slots, of {}", l.free, l.capacity));
    }
    // A ticket owes a block to each page that isn't copied yet, and to nothing else.
    for (i, t) in b.tickets.iter().enumerate() {
        let pages = t.open && t.asset & crate::load::TILE == 0;
        let left = if pages { b.asset(t.asset).copied..b.asset(t.asset).n } else { 0..0 };
        if l.ticket[i].iter().enumerate().any(|(k, &n)| (n > 0) != left.contains(&(k as u8))) {
            return Err(format!("ticket {i} holds blocks {:?}, but waits for pages {left:?}", l.ticket[i]));
        }
    }
    let (mut held, mut spare) = (0, 0);
    for a in b.pages.assets.iter().filter(|a| a.state != State::Free) {
        let mine = a.slots[..usize::from(a.copied)].iter().map(|&s| u32::from(l.slot[s as usize])).sum::<u32>();
        held += mine;
        spare += if a.refs == 0 { mine } else { 0 };
    }
    if (l.spare, l.waiting) != (spare, slots - held) {
        return Err(format!("{} blocks spare and {} waiting, but counted {spare} and {}", l.spare, l.waiting, slots - held));
    }
    Ok(())
}

/// No piece of the card belongs to two pages, none in use is given out as free, and none is lost.
pub fn places(b: &Brain) -> Result<(), String> {
    use crate::pieces::PIECE;
    let Some((l, lie)) = b.pages.slots.blocks.as_ref().and_then(|l| Some((l, l.lie.as_ref()?))) else { return Ok(()) };
    let mut own = std::collections::HashMap::new();
    for (slot, (&at, &kib)) in lie.at.iter().zip(&l.slot).enumerate().filter(|(_, (_, k))| **k > 0) {
        for p in at..at + u32::from(kib) / PIECE {
            if lie.pieces.block_of(at) != lie.pieces.block_of(p) || lie.pieces.is_free(p) {
                return Err(format!("slot {slot} lies at piece {at}, {kib} KiB, on free ones or over a border"));
            }
            if let Some(other) = own.insert(p, slot) {
                return Err(format!("piece {p} belongs to slots {other} and {slot}"));
            }
        }
    }
    let all = l.capacity / PIECE;
    match own.len() as u32 + lie.pieces.free_pieces() {
        n if n == all => Ok(()),
        n => Err(format!("{n} pieces in use or free, of {all}")),
    }
}

/// Pages wanted now, by step of detail: all of them, and those being drawn.
pub fn by_step(b: &Brain) -> [[u32; 2]; 12] {
    let mut out = [[0; 2]; 12];
    for n in b.nodes.iter().filter(|n| n.is(USED) && !n.is(FIXED)) {
        let row = &mut out[usize::from(n.tier.min(11))];
        row[0] += u32::from(n.pages);
        row[1] += if n.is(ON) { u32::from(n.pages) } else { 0 };
    }
    out
}

/// Pages wanted now, by kind of zone.
pub fn by_kind(b: &Brain, world: &World) -> std::collections::BTreeMap<&'static str, u32> {
    let mut out = std::collections::BTreeMap::new();
    for n in b.nodes.iter().filter(|n| n.is(USED) && !n.is(FIXED)) {
        let content = b.places[n.cell as usize].content;
        *out.entry(world.zones[content as usize].kind.label).or_default() += u32::from(n.pages);
    }
    out
}

/// How much of each step of detail is drawn round a place: for one file and one band of
/// distances, the zones there, and the groups of each step that are on in all of them, one
/// that is still sliding in counting for as much as it has slid.
pub fn steps_near(b: &Brain, cam: WorldPos, content: u32, band: std::ops::Range<f32>) -> (u32, [f32; 12]) {
    let mut out = [0.0; 12];
    let inside = |cell: usize| {
        let p = &b.places[cell];
        p.content == content && band.contains(&len(cam.rel(&p.origin)))
    };
    for n in b.nodes.iter().filter(|n| n.is(ON) && !n.is(FIXED) && inside(n.cell as usize)) {
        out[usize::from(n.tier.min(11))] += n.w;
    }
    ((0..b.places.len()).filter(|&c| inside(c)).count() as u32, out)
}

/// The far record of a zone, among the steps of [`costs`].
pub const FAR_STEP: usize = 12;

/// Clusters drawn in one place, for each direction that sees them.
pub struct Cost {
    /// `u32::MAX` for a block of several zones.
    pub content: u32,
    pub step: usize,
    /// Metres from the camera to the middle of the zone.
    pub away: f32,
    /// Seen or not, and in each direction.
    pub all: f32,
    pub seen: PerView,
}

/// What the land costs now, piece by piece, as the steering counts it.
pub fn costs(b: &Brain) -> Vec<Cost> {
    const FULL: f32 = 96.0;
    let views = Views::new(b.cfg.aspect, b.cfg.fov_y);
    let place = |cell: u32| (b.places[cell as usize].content, b.local(cell));
    let mut out = Vec::new();
    for n in b.nodes.iter().filter(|n| n.is(ON) && !n.is(FIXED)) {
        let (content, at) = place(n.cell);
        let middle = std::array::from_fn(|k| (n.bx[k] + n.bx[k + 3]) * 0.5 - at[k]);
        let radius = 0.5 * len(std::array::from_fn(|k| n.bx[k + 3] - n.bx[k]));
        let all = n.net / FULL;
        out.push(Cost { content, step: usize::from(n.tier.min(11)), away: len(at), all, seen: views.of(middle, radius, all) });
    }
    let (cells, first) = (b.places.len(), (b.supers + b.blocks) as usize);
    for i in 0..cells + b.blocks as usize {
        let (e, cell, tris) = match i.checked_sub(cells) {
            None => (&b.entries[first + i], i as u32, ZONE_TRIS),
            Some(k) => (&b.entries[b.supers as usize + k], b.members[k][0], BLOCK_TRIS),
        };
        if e.slot != NO_SLOT {
            let (content, at) = place(cell);
            let content = if i < cells { content } else { u32::MAX };
            let all = tris / FULL;
            out.push(Cost { content, step: FAR_STEP, away: len(at), all, seen: views.of(scale(at, -1.0), 500.0, all) });
        }
    }
    out
}

/// Groups that are wanted while a coarser one that they need isn't. They wait.
pub fn without_parents(b: &Brain) -> usize {
    b.nodes.iter().filter(|n| n.is(USED) && !n.is(FIXED) && n.linked < n.need).count()
}

/// The most pixels that a shape still missing leaves the picture wrong by, and how many are missing in
/// view. Worked out afresh, not taken from what the queue goes by.
pub fn missing(b: &Brain) -> (f32, usize) {
    let on_way = b.tickets.iter().filter(|t| t.open).map(|t| t.asset);
    let all = b.queued.iter().chain(&b.held).copied().chain(on_way).filter(|&h| b.is_shape(h));
    let px = all.map(|h| b.score(b.asset(h).who, b.asset(h).reach, [true, false]).2.abs()).filter(|&px| px > 0.0);
    px.fold((0.0, 0), |(most, n), px| (px.max(most), n + 1))
}

/// Finer groups of what is drawn: their bits and boxes, and the metres within which they are wanted.
fn finer(b: &Brain, id: usize) -> impl Iterator<Item = (u32, crate::meta::ChildRef, f32)> + '_ {
    let n = b.nodes[id];
    let a = &b.pages.assets[n.asset as usize];
    let mut at = a.kids;
    (0..usize::from(a.kids_n)).map(move |bit| {
        let k = b.kid_lists.step(&mut at, bit);
        (bit as u32, k, b.reach_of(n.cell, &k, n.reach, n.cap).0)
    })
}

/// A card's answer for [`Brain::won`], in a world where only what touches some region is seen.
/// `sees` gets a zone and a box in it.
pub fn answer(b: &Brain, sees: &dyn Fn(u32, &Box3) -> bool) -> Vec<(u32, u32)> {
    let drawn = |n: &crate::brain::Node| n.is(USED) && n.is(ON) && !n.is(FIXED) && sees(n.cell, &n.bx);
    let ids = (0..b.nodes.len()).filter(|&i| drawn(&b.nodes[i]));
    ids.map(|i| {
        let n = &b.nodes[i];
        let bits = finer(b, i).filter(|(bit, k, _)| n.kids_on >> bit & 1 == 0 && sees(n.cell, &k.bounds()));
        (n.entry, bits.map(|(bit, ..)| 1 << bit).sum())
    })
    .chain((0..b.places.len()).map(|c| (c, b.entries[(b.supers + b.blocks) as usize + c])).filter_map(|(c, e)| {
        let bounds = b.zones[b.places[c].content as usize].bounds;
        (e.slot != NO_SLOT && sees(c as u32, &bounds)).then_some((b.supers + b.blocks + c as u32, 0))
    }))
    .collect()
}

/// Under what is drawn: finer groups that are seen and well within their distance but not drawn, and
/// drawn ones that nobody sees and the ladder doesn't need.
pub fn misplaced(b: &Brain, sees: &dyn Fn(u32, &Box3) -> bool) -> [usize; 2] {
    let mut out = [0; 2];
    for i in (0..b.nodes.len()).filter(|&i| b.nodes[i].is(USED) && b.nodes[i].is(ON) && !b.nodes[i].is(FIXED)) {
        let n = &b.nodes[i];
        for (bit, k, reach) in finer(b, i) {
            let bx = k.bounds();
            let away = crate::pos::box_dist(b.local(n.cell), &bx);
            let on = n.kids_on >> bit & 1 == 1;
            out[0] += usize::from(!on && away < reach * 0.7 && sees(n.cell, &bx) && sees(n.cell, &n.bx));
        }
        // Whoever has finer groups on is needed for them.
        let away = crate::pos::box_dist(b.local(n.cell), &n.bx);
        out[1] += usize::from(n.kids == 0 && away > b.ladder(n.reach) && !sees(n.cell, &n.bx));
    }
    out
}

/// Texture tiles in use, by the step of the coarsest group that wants them: ground pictures, by seen
/// groups, and by unseen ones only.
pub fn tiles_by_step(b: &Brain) -> [[u32; 3]; 13] {
    let mut of: HashMap<u32, (usize, usize)> = HashMap::new();
    for n in b.nodes.iter().filter(|n| n.is(USED) && !n.is(FIXED)) {
        let content = b.places[n.cell as usize].content;
        let a = &b.pages.assets[n.asset as usize];
        let mut at = Walk::from(a.tex);
        for i in 0..usize::from(a.tex_n) {
            let t = b.tex_lists.next_block(&mut at);
            let Some(h) = b.tiles.table.get(crate::brain::key(content, t.block)).filter(|_| !t.is_near() && n.tex_on.has(i)) else { continue };
            let class = if t.tiles & crate::meta::PICTURE != 0 { 0 } else { 1 + usize::from(n.is(crate::brain::UNSEEN)) };
            let old = of.entry(h).or_insert((usize::from(n.tier.min(12)), class));
            *old = (old.0.max(usize::from(n.tier.min(12))), old.1.min(class));
        }
    }
    let mut out = [[0; 3]; 13];
    of.into_iter().for_each(|(h, (tier, class))| out[tier][class] += u32::from(b.tiles.assets[h as usize].n));
    out
}

/// Texture tiles that groups wear which won a pixel lately: how many aren't there yet, and how many are.
pub fn tiles_of_winners(b: &Brain) -> [u32; 2] {
    let mut all = std::collections::HashSet::new();
    for n in b.nodes.iter().filter(|n| n.is(USED) && n.is(ON) && !n.is(FIXED) && n.looked + 1 >= b.winners.epoch) {
        let content = b.places[n.cell as usize].content;
        let a = &b.pages.assets[n.asset as usize];
        let mut at = Walk::from(a.tex);
        for i in 0..usize::from(a.tex_n) {
            let t = b.tex_lists.next_block(&mut at);
            if !t.is_near() && n.tex_on.has(i) {
                all.extend(b.tiles.table.get(crate::brain::key(content, t.block)));
            }
        }
    }
    all.into_iter().fold([0; 2], |mut sum, h| {
        let a = &b.tiles.assets[h as usize];
        sum[usize::from(a.state == State::Live)] += u32::from(a.n);
        sum
    })
}

/// What the pools hold, for [`Brain::won`]: pages of groups that won a pixel lately, of other seen
/// ones, of the ladder; near pages; pages that nothing needs. Then tiles: pictures, skies, those that
/// winners, other seen groups and the ladder wear, and those that nothing needs.
pub fn held_for(b: &Brain) -> ([u32; 5], [u32; 6]) {
    let class = |n: &crate::brain::Node| {
        if n.is(crate::brain::UNSEEN) { 2 } else if n.is(ON) && n.looked + 1 >= b.winners.epoch { 0 } else { 1 }
    };
    let (mut pages, mut tiles) = ([0; 5], [0; 6]);
    let mut of: HashMap<u32, usize> = HashMap::new();
    let mut shape = vec![4usize; b.pages.assets.len()];
    for n in b.nodes.iter().filter(|n| n.is(USED) && !n.is(FIXED)) {
        let a = &b.pages.assets[n.asset as usize];
        let s = &mut shape[n.asset as usize];
        *s = (*s).min(class(n));
        let content = b.places[n.cell as usize].content;
        let mut at = Walk::from(a.tex);
        for i in 0..usize::from(a.tex_n) {
            let t = b.tex_lists.next_block(&mut at);
            let Some(h) = b.tiles.table.get(crate::brain::key(content, t.block)).filter(|_| !t.is_near() && n.tex_on.has(i)) else { continue };
            let c = if t.tiles & crate::meta::PICTURE != 0 { 0 } else if t.tiles & crate::meta::SKY != 0 { 1 } else { 2 + class(n) };
            let old = of.entry(h).or_insert(c);
            *old = (*old).min(c);
        }
    }
    for (i, a) in b.pages.assets.iter().enumerate().filter(|(_, a)| a.state == State::Live) {
        let near = a.key as u32 & NEAR != 0;
        pages[if a.refs == 0 { 4 } else if near { 3 } else { shape[i] }] += u32::from(a.n);
    }
    for (i, a) in b.tiles.assets.iter().enumerate().filter(|(_, a)| a.state == State::Live) {
        tiles[of.get(&(i as u32)).copied().unwrap_or(5)] += u32::from(a.n);
    }
    (pages, tiles)
}

/// Pages of shapes that something needs, and what is drawn of them. By sort, land, parts of models and batches of
/// copies, and then those in the view and the rest of the circle: all pages, those of groups that are wholly
/// replaced by finer ones and only stand behind them, and the share of all triangles that is drawn, in pages.
pub fn uses(b: &Brain) -> [[[f32; 3]; 2]; 3] {
    let mut of: HashMap<u32, (usize, bool, f32)> = HashMap::new();
    for n in b.nodes.iter().filter(|n| n.is(USED) && !n.is(FIXED)) {
        let sort = if !n.is(COPIES) { 0 } else if n.cap < NO_CAP { 1 } else { 2 };
        let drawn = if n.is(ON) { (n.net / f32::from(n.tris.max(1))).clamp(0.0, 1.0) } else { 0.0 };
        let (_, seen, most) = of.entry(n.asset).or_insert((sort, false, 0.0));
        (*seen, *most) = (*seen || !n.is(crate::brain::UNSEEN), most.max(drawn));
    }
    let mut out = [[[0.0; 3]; 2]; 3];
    for (asset, (sort, seen, drawn)) in of {
        let a = &b.pages.assets[asset as usize];
        if a.state != State::Live {
            continue;
        }
        let (pages, row) = (f32::from(a.n), &mut out[sort][usize::from(!seen)]);
        row[0] += pages;
        row[1] += if drawn < 0.02 { pages } else { 0.0 };
        row[2] += pages * drawn;
    }
    out
}

/// For a count: whatever the page store holds or waits for, one line each. Content, group, near pages, how many need it, state,
/// pages, KiB, metres, radius of its box, reach, in the view, unseen, in how many places it is on.
pub fn fills(b: &Brain) -> Vec<String> {
    let mut out = Vec::new();
    for (i, a) in b.pages.assets.iter().enumerate().filter(|(_, a)| a.state != State::Free) {
        let near = a.key as u32 & NEAR != 0;
        let shape = if near { b.pages.table.get(a.key ^ u64::from(NEAR)) } else { Some(i as u32) };
        let blocks = b.pages.slots.blocks.as_ref();
        let kib: u32 = a.slots[..usize::from(a.copied)].iter().map(|&s| blocks.map_or(16, |b| u32::from(b.slot[s as usize]))).sum();
        let (mut d, mut r, mut reach, mut view, mut unseen, mut on) = (f32::MAX, 0.0f32, 0.0f32, false, true, 0);
        let (mut drawn, mut sort, mut wants) = (0.0f32, 3, 0.0f32);
        let mut u = shape.map_or(crate::wheel::NONE, |s| b.pages.assets[s as usize].users);
        while u != crate::wheel::NONE {
            let n = &b.nodes[u as usize];
            let at = b.local(n.cell);
            let away = box_dist(at, &n.bx).max(b.nearest(at, n.cell, n.group, false).near);
            if away < d {
                (d, r, reach) = (away, 0.5 * len(std::array::from_fn(|k| n.bx[k + 3] - n.bx[k])), n.reach);
            }
            view |= b.sees(n.cell, &n.bx);
            unseen &= n.is(UNSEEN);
            on += u32::from(n.is(ON));
            drawn = drawn.max(if n.is(ON) { (n.net / f32::from(n.tris.max(1))).clamp(0.0, 1.0) } else { 0.0 });
            sort = if n.is(FIXED) { 4 } else if !n.is(COPIES) && !b.costs.get(b.places[n.cell as usize].content as usize).is_some_and(|c| c.is_model(n.group)) { 0 } else if n.cap == crate::brain::COARSEST { 1 } else if n.cap < NO_CAP { 2 } else { 3 };
            wants = wants.max(b.whole(n.reach));
            u = n.same_next;
        }
        out.push(format!("{} {} {} {} {:?} {} {kib} {d:.1} {r:.1} {reach:.1} {} {} {on} {:.2} {drawn:.3} {sort} {wants:.1}", a.key >> 32, a.key as u32 & !NEAR, u8::from(near), a.refs, a.state, a.n, u8::from(view), u8::from(unseen), a.rank));
    }
    out
}

/// All tile blocks that something needs, there or not: whose, and the first tile.
pub fn tiles_wanted(b: &Brain) -> Vec<(u32, u32)> {
    b.tiles.assets.iter().filter(|a| a.refs > 0).map(|a| ((a.key >> 32) as u32, a.key as u32)).collect()
}

/// How far off zones' own shaders draw now, in metres.
pub fn own_look_until(b: &Brain) -> f32 {
    b.live[0]
}

/// All blocks of tiles that a zone's own shader reads and that a drawn group wears: whose, the first tile, how many metres off
/// the nearest of those groups is drawn, is it asked for, is it there, and does that shader draw one of them just now, near pages and
/// all. Only where `Brain::read_only` was told.
pub fn own_worn(b: &Brain) -> Vec<(u32, u32, f32, [bool; 3])> {
    let mut worn = std::collections::BTreeMap::<(u32, u32), (f32, bool)>::new();
    for n in b.nodes.iter().filter(|n| n.is(USED) && n.is(ON) && !n.is(FIXED)) {
        let (a, content) = (&b.pages.assets[n.asset as usize], b.places[n.cell as usize].content);
        let (away, mut at) = (b.shown_at(n), Walk::from(a.tex));
        let draws = b.drawn_live(n, away) && !b.lacks_near(n, away);
        for _ in 0..a.tex_n {
            let t = b.tex_lists.next_block(&mut at);
            // Further off than its sharpness shows, nobody asks for it, whoever reads it.
            let own = b.reads.get(content as usize).and_then(|r| r.get(t.block as usize)).is_some_and(|r| r & crate::load::READ_BY_OWN != 0);
            if !t.is_near() && own && t.tiles & crate::meta::SKY == 0 && away < b.sharp_to(&t, b.stats.sharp).min(n.reach) {
                let (nearest, drawn) = worn.entry((content, t.block)).or_insert((f32::MAX, false));
                (*nearest, *drawn) = (nearest.min(away), *drawn || draws);
            }
        }
    }
    let asset = |c, block| b.tiles.table.get(crate::brain::key(c, block)).map(|h| &b.tiles.assets[h as usize]).filter(|a| a.refs > 0);
    let is = |c, block, drawn| [asset(c, block).is_some(), asset(c, block).is_some_and(|a| a.state == State::Live), drawn];
    worn.into_iter().map(|((c, block), (away, drawn))| (c, block, away, is(c, block, drawn))).collect()
}

/// How many tiles this place would need if textures kept `sharp` of their distances.
pub fn tiles_at(b: &Brain, sharp: f32) -> u32 {
    b.tiles_at(sharp, b.tight)
}

/// Do the sharpest skies wait until one is nearly under them, and is less held for what may come, because not all tiles fit?
pub fn tight(b: &Brain) -> bool {
    b.tight
}

/// Does one fly so fast that textures come with their whole lead even where room is tight?
pub fn flies_fast(b: &Brain) -> bool {
    b.flies_fast
}

/// As if not all tiles fitted.
pub fn make_tight(b: &mut Brain) {
    b.tight = true;
    b.wake(false, true);
}

/// The texture tiles that something needs, for each kind of zone, and how many of all of them aren't there yet.
pub fn tiles_of(b: &Brain) -> (Vec<u32>, u32) {
    let (mut of, mut lacks) = (vec![0; b.zones.len()], 0);
    for a in b.tiles.assets.iter().filter(|a| a.refs > 0) {
        of[(a.key >> 32) as usize] += u32::from(a.n);
        lacks += if a.state == State::Live { 0 } else { u32::from(a.n) };
    }
    (of, lacks)
}

/// All shapes and near pages that something needs: content, group, is it near pages, is it in view, pages.
pub fn holders(b: &Brain) -> Vec<(u32, u32, bool, bool, u32)> {
    let mut seen = vec![false; b.pages.assets.len()];
    let mut in_view = std::collections::HashSet::new();
    for n in b.nodes.iter().filter(|n| n.is(USED) && !n.is(FIXED) && !n.is(crate::brain::UNSEEN)) {
        seen[n.asset as usize] = true;
        in_view.insert(crate::brain::key(b.places[n.cell as usize].content, n.group));
    }
    let live = b.pages.assets.iter().enumerate().filter(|(_, a)| a.state == State::Live && a.refs > 0);
    live.map(|(i, a)| {
        let near = a.key as u32 & NEAR != 0;
        let view = if near { in_view.contains(&(a.key & !u64::from(NEAR))) } else { seen[i] };
        ((a.key >> 32) as u32, a.key as u32 & !NEAR, near, view, u32::from(a.n))
    })
    .collect()
}

/// What is on: zone, group, pages, and the finer groups that stand in for a part of it.
pub fn standing(b: &Brain) -> Vec<([u32; 3], Vec<u32>)> {
    let on = (0..b.nodes.len()).filter(|&i| b.nodes[i].is(USED) && b.nodes[i].is(ON) && !b.nodes[i].is(FIXED));
    on.map(|i| {
        let n = &b.nodes[i];
        let finer = finer(b, i).filter(|(bit, ..)| n.kids_on >> bit & 1 == 1).map(|(_, k, _)| k.group).collect();
        ([n.cell, n.group, u32::from(n.pages)], finer)
    })
    .collect()
}

/// A batch of copies: which it is, and how it came to be drawn.
pub struct Batch {
    pub which: (u32, u32),
    pub away: f32,
    /// From here on it takes over from the shapes that its copies are joined into far away.
    pub due_at: f32,
    pub loaded: bool,
    pub on: bool,
    pub seen: bool,
    /// Drawn from this frame on. Then: by how many pixels its copies' shapes differ from the joined ones.
    pub step_px: Option<f32>,
}

/// All batches that the brain knows, for telling how each came.
pub fn batches(b: &Brain) -> Vec<Batch> {
    let model = |n: &Node| n.cap < NO_CAP;
    let mut finer: HashMap<u32, Vec<usize>> = HashMap::new();
    for (i, n) in b.nodes.iter().enumerate() {
        if n.is(USED) && n.is(ON) && !n.is(FIXED) && model(n) {
            n.parents().iter().for_each(|p| finer.entry(p >> 5).or_default().push(i));
        }
    }
    let far = |n: &Node| b.far(&b.soft, [n.reach, n.cap], true);
    let mut out = Vec::new();
    for n in b.nodes.iter().filter(|n| n.is(USED) && !n.is(FIXED) && n.is(COPIES) && !model(n)) {
        let away = box_dist(b.local(n.cell), &n.bx);
        // The coarsest step of its models that is drawn already, for others' sake.
        let mut reach = 0.0f32;
        for p in n.parents().iter().filter(|p| model(&b.nodes[(**p >> 5) as usize])) {
            for &i in finer.get(&(p >> 5)).into_iter().flatten() {
                if away < far(&b.nodes[i]) {
                    reach = reach.max(b.nodes[i].reach);
                }
            }
        }
        let step = b.cfg.limit_px * b.whole(reach) / away.max(1.0);
        out.push(Batch {
            which: (n.cell, n.group),
            away,
            due_at: far(n),
            loaded: b.pages.assets[n.asset as usize].state == State::Live,
            on: n.is(ON),
            seen: b.sees(n.cell, &n.bx),
            step_px: (n.is(ON) && n.on_at == b.frame).then_some(step),
        });
    }
    out
}

/// A batch that came or went with a step: zone and group, metres away, pixels that the whole change is worth, weight
/// before and after.
pub type Step = ((u32, u32), f32, f32, [f32; 2]);

/// Watches how fast shapes change on the screen, from one frame to the next.
#[derive(Default)]
pub struct Pace {
    was: HashMap<(u32, u32), f32>,
    /// The most pixels a second so far, of what comes or goes in view: groups by the clock, and batches of
    /// copies in any way.
    pub most: [f32; 2],
    /// Batches that came on or went off with a step, against all that did.
    pub steps: [u32; 2],
    /// Those with a step.
    pub which: Vec<Step>,
    /// The most that what grows out of nothing grew or shrank in a frame, against what is allowed.
    pub growth: f32,
    /// The most by which the detail of copies changed in a frame, in halvings: on the card, and in the brain's
    /// own cut.
    pub shift: [f32; 2],
    soft: Option<[[f32; 2]; 2]>,
    /// Slides that came into view half way, begun where nobody saw them.
    pub half: u32,
    /// What changed by over 2 pixels at once in the last frame, in view.
    pub jumps: u32,
    hidden: std::collections::HashSet<(u32, u32)>,
}

impl Pace {
    /// After a frame of the brain. `dt`: what it took. After a jump of the camera use a new one.
    pub fn look(&mut self, b: &Brain, dt: f32) {
        let s = b.softness_of_models();
        let soft = [[s.all, s.far], b.soft.models].map(|[all, far]| [all.log2(), far]);
        // Right after a jump detail goes where it fits at once.
        if let Some(was) = self.soft.replace(soft).filter(|_| !b.settling) {
            self.shift = [0, 1].map(|k| self.shift[k].max((soft[k][0] - was[k][0]).abs() + (soft[k][1] - was[k][1]).abs()));
        }
        self.jumps = 0;
        let (mut now, mut hidden) = (HashMap::new(), std::collections::HashSet::new());
        for n in b.nodes.iter().filter(|n| n.is(USED) && !n.is(FIXED)) {
            let w = if n.is(ON) { n.w } else { 0.0 };
            now.insert((n.cell, n.group), w);
            if n.is(EASING) {
                let sees = b.sees(n.cell, &n.bx);
                self.half += u32::from(sees && self.hidden.contains(&(n.cell, n.group)));
                if !sees {
                    hidden.insert((n.cell, n.group));
                }
            }
            let before = self.was.get(&(n.cell, n.group)).copied();
            let step = (w - before.unwrap_or(0.0)).abs();
            if step > 0.0 && b.sees(n.cell, &n.bx) && step * b.change_px(n, n.reach, box_dist(b.local(n.cell), &n.bx)) > 2.0 {
                self.jumps += 1;
            }
            let Some(was) = before else { continue };
            let (batch, d) = (b.is_batch(n), box_dist(b.local(n.cell), &n.bx));
            if w != was && b.grows(n) && b.sees(n.cell, &n.bx) {
                // Flying fast it may take less, see `GROW_WAY`.
                let takes = b.cfg.late_most_s[1].min(GROW_WAY / b.speed.max(1.0));
                self.growth = self.growth.max((w - was).abs() * takes / dt);
                continue;
            }
            if w == was || !b.sees(n.cell, &n.bx) || !(batch || n.is(EASING)) {
                continue;
            }
            let px = (w - was).abs() * b.change_px(n, n.reach, d);
            let k = usize::from(batch);
            self.most[k] = self.most[k].max(px / dt);
            if batch && (w == 0.0 || was == 0.0) {
                if px > 0.5 {
                    self.steps[0] += 1;
                    self.which.push(((n.cell, n.group), d, px / (w - was).abs(), [was, w]));
                }
                self.steps[1] += 1;
            }
        }
        (self.was, self.hidden) = (now, hidden);
    }
}

/// Pages that zones' own shaders would draw if their near pages were there: in view, and outside. What finer groups
/// have replaced doesn't count.
pub fn near_lacks(b: &Brain) -> [u32; 2] {
    let mut out = [0; 2];
    for (i, n) in b.nodes.iter().enumerate().filter(|(_, n)| n.is(USED) && n.is(ON) && !n.is(FIXED)) {
        if b.lacks_near(n, b.shown_at(n)) {
            let bare = finer(b, i).next().is_none() || finer(b, i).any(|(bit, k, _)| n.kids_on >> bit & 1 == 0 && b.sees(n.cell, &k.bounds()));
            out[usize::from(!(bare && b.sees(n.cell, &n.bx)))] += u32::from(n.pages);
        }
    }
    out
}

/// Groups that are to be drawn, are loaded, and wait for near pages which nobody has asked for.
pub fn waits_in_vain(b: &Brain) -> Vec<u32> {
    let mut out = Vec::new();
    for n in b.nodes.iter().filter(|n| n.is(USED) && !n.is(FIXED) && !n.is(ON) && n.linked == n.need) {
        let a = &b.pages.assets[n.asset as usize];
        let least = b.nearest(b.local(n.cell), n.cell, n.group, false);
        let reach = b.far(&b.soft, [n.reach, n.cap], !n.is(UNSEEN)).min(b.held(n));
        let due = a.state == State::Live && least.until < 0.0 && box_dist(b.local(n.cell), &n.bx).max(least.near) < reach;
        let settled = n.parents().iter().all(|p| {
            let p = &b.nodes[(p >> 5) as usize];
            p.is(ON) && p.w == 1.0
        });
        let d = b.shown_at(n);
        if due && settled && d <= b.live[0] && b.waits_for_near(n, d) && b.pages.table.get(a.key ^ u64::from(NEAR)).is_none() {
            out.push(n.group);
        }
    }
    out
}

/// Near pages that are needed.
pub fn near_held(b: &Brain) -> u32 {
    b.pages.assets.iter().filter(|a| a.refs > 0 && a.key as u32 & NEAR != 0).map(|a| u32::from(a.n)).sum()
}

/// Pages of shapes held, by group: whether it is a copy's part, whether it counts as seen, whether it is on,
/// then zone, group and pages, and its box. A page that several zones share counts for the first.
pub fn held_by(b: &Brain) -> Vec<([bool; 3], [u32; 3], Box3)> {
    let mut done = std::collections::HashSet::new();
    let nodes = b.nodes.iter().filter(|n| n.is(USED) && !n.is(FIXED) && b.pages.assets[n.asset as usize].state == State::Live);
    nodes.filter(|n| done.insert(n.asset)).map(|n| ([n.tier & crate::meta::MODEL != 0, !n.is(crate::brain::UNSEEN), n.is(ON)], [n.cell, n.group, u32::from(b.pages.assets[n.asset as usize].n)], n.bx)).collect()
}

/// For looking into a slow start: why a group isn't drawn, and all the coarser ones it waits for.
pub fn why_not(b: &Brain, cell: u32, group: u32) -> Vec<String> {
    let mut all = Vec::new();
    let mut due = vec![b.by_key.get(crate::brain::key(cell, group))];
    while let Some(id) = due.pop() {
        let Some(id) = id else {
            all.push(format!("cell {cell} group {group} is unknown"));
            continue;
        };
        let n = &b.nodes[id as usize];
        if n.is(ON) || n.is(FIXED) || all.len() > 24 {
            continue;
        }
        let px = b.cfg.limit_px * b.whole(n.reach) / crate::pos::box_dist(b.local(n.cell), &n.bx).max(1.5);
        let a = &b.pages.assets[n.asset as usize];
        let old = b.winners.epoch;
        all.push(format!(
            "group {} tier {}: {px:.0} px, {:?} rank {:.1}, called {} epochs ago, unseen {}, seen {}, linked {} of {}, ups {}, flags {:b}",
            n.group, n.tier, a.state, a.rank, old - n.called, n.is(crate::brain::UNSEEN), b.is_seen(id), n.linked, n.need, a.ups_n, n.flags
        ));
        for &p in n.parents() {
            let up = &b.nodes[(p >> 5) as usize];
            all.push(format!(
                "  parent {} fixed {} on {} since {} frames, unseen {}, won {:b} was {:b} of epoch {} now {}, bit {}, looked {}",
                up.group, up.is(FIXED), up.is(ON), b.frame.saturating_sub(up.on_at), up.is(crate::brain::UNSEEN), up.won, up.was, up.epoch, old, p & 31, up.looked
            ));
        }
        due.extend(n.parents().iter().map(|&p| Some(p >> 5)));
    }
    all
}

/// What in view is off by more than `px` pixels, because it isn't there yet or still slides: how many groups, and the most
/// pixels of any. What nobody has even asked for counts too.
pub fn off(b: &Brain, px: f32) -> (u32, f32) {
    let (mut count, mut most) = (0, 0.0f32);
    for n in b.nodes.iter().filter(|n| n.is(USED) && !n.is(FIXED)) {
        let at = b.local(n.cell);
        let far = b.far(&b.soft, [n.reach, n.cap], true).min(b.held(n)) * 0.9;
        let d = b.nearest(at, n.cell, n.group, false).from(box_dist(at, &n.bx), far);
        if b.sees(n.cell, &n.bx) && d < far {
            let by = if n.is(ON) { 1.0 - n.w } else { 1.0 } * b.change_px(n, n.reach, d);
            count += u32::from(by > px);
            most = most.max(by);
        }
    }
    gaps(b, |_, by| {
        count += u32::from(by > px);
        most = most.max(by);
    });
    (count, most)
}

/// How many groups in view should be drawn within `share` of their distances and aren't there at all, though the picture is wrong by
/// more than `px` without them. One that blends in by its distance is there. `within`: only those so many metres off that have a node.
pub fn holes(b: &Brain, within: Option<f32>, share: f32, px: f32) -> u32 {
    let mut count = 0;
    for n in b.nodes.iter().filter(|n| n.is(USED) && !n.is(FIXED) && !n.is(ON)) {
        let at = b.local(n.cell);
        let far = b.far(&b.soft, [n.reach, n.cap], true).min(b.held(n)) * 0.9 * share;
        let d = b.nearest(at, n.cell, n.group, false).from(box_dist(at, &n.bx), far);
        count += u32::from(b.sees(n.cell, &n.bx) && d < far && within.is_none_or(|w| d <= w) && b.cfg.limit_px * b.whole(n.reach) / d.max(1.0) > px);
    }
    if within.is_none() {
        gaps(b, |_, by| count += u32::from(by > px));
    }
    count
}

/// The same for what moves by itself, by where it really is: `away` gives the metres from a place in a zone of a kind to the
/// nearest copy of the model that a group is a part of, if it moves. What [`off`] says rests on the streamer's own guess.
pub fn riders_off(b: &Brain, px: f32, away: &dyn Fn(u32, u32, crate::pos::V3) -> Option<f32>) -> (u32, f32) {
    let (mut count, mut most) = (0, 0.0f32);
    let mut found = |by: f32| (count, most) = (count + u32::from(by > px), by.max(most));
    for n in b.nodes.iter().filter(|n| n.is(USED) && !n.is(FIXED)) {
        let (at, content) = (b.local(n.cell), b.places[n.cell as usize].content);
        if b.sees(n.cell, &n.bx)
            && let Some(d) = away(content, n.group, at).map(|d| d.max(box_dist(at, &n.bx)))
            && d < b.far(&b.soft, [n.reach, n.cap], true).min(b.held(n)) * 0.9
        {
            let by = if n.is(ON) { 1.0 - n.w } else { 1.0 } * b.cfg.limit_px * b.whole(n.reach) / d.max(1.0);
            found(by);
        }
        let a = &b.pages.assets[n.asset as usize];
        let mut list = a.kids;
        for bit in 0..if n.is(ON) && a.has_record { usize::from(a.kids_n) } else { 0 } {
            let k = b.kid_lists.step(&mut list, bit);
            if n.kids >> bit & 1 == 1 || b.by_key.get(key(n.cell, k.group)).is_some() || !b.sees(n.cell, &k.bounds()) {
                continue;
            }
            let Some(d) = away(content, k.group, at).map(|d| d.max(box_dist(at, &k.bounds()))) else { continue };
            let (reach, cap) = b.reach_of(n.cell, &k, n.reach, n.cap);
            let held = b.seats.held(content, Needing::of(&k), tighter(n.tight));
            if d < b.far(&b.soft, [reach, cap], true).min(held) * 0.9 {
                found(b.cfg.limit_px * b.whole(reach) / d.max(1.0));
            }
        }
    }
    (count, most)
}

/// Groups in view for which something is loaded too late: it stands behind what is only half as wrong. First their shape,
/// because another copy of their zone that needs it less speaks for it; then the near pages that a loaded shape waits for.
pub fn stand_behind(b: &Brain) -> [u32; 2] {
    let mut out = [0; 2];
    for (id, n) in b.nodes.iter().enumerate().filter(|(_, n)| n.is(USED) && !n.is(FIXED) && !n.is(ON) && b.sees(n.cell, &n.bx)) {
        let a = &b.pages.assets[n.asset as usize];
        let shape = a.state != State::Live;
        let own = b.score(id as u32, n.reach, [shape, false]).1;
        let a = if shape { a } else {
            let Some(m) = b.pages.table.get(a.key ^ u64::from(NEAR)) else { continue };
            &b.pages.assets[m as usize]
        };
        if a.refs > 0 && a.state != State::Live && b.rank_now(a, shape) > own + 1.0 {
            out[usize::from(!shape)] += 1;
        }
    }
    out
}

/// Finer groups that would be drawn, being in view, near enough and with all in place that they hang from, and that don't
/// even exist: how many, and the most pixels that one is off by. At rest there must be none.
pub fn absent(b: &Brain) -> (u32, f32) {
    let (mut count, mut most) = (0, 0.0f32);
    gaps(b, |_, by| (count, most) = (count + 1, by.max(most)));
    (count, most)
}

/// All that is drawn, for telling what changes while one stands still: number, cell, group, weight, does it slide by the clock, does it move
/// by itself, pixels that its whole slide is worth, is it in view.
pub struct Drawn {
    pub id: u32,
    pub cell: u32,
    pub group: u32,
    pub w: f32,
    pub eases: bool,
    pub wakes: bool,
    pub px: f32,
    pub seen: bool,
    pub tris: u32,
}

pub fn drawn(b: &Brain, mut f: impl FnMut(Drawn)) {
    for (id, n) in b.nodes.iter().enumerate().filter(|(_, n)| n.is(USED) && n.is(ON) && !n.is(FIXED)) {
        let d = box_dist(b.local(n.cell), &n.bx).max(b.nearest(b.local(n.cell), n.cell, n.group, false).near);
        f(Drawn { id: id as u32, cell: n.cell, group: n.group, w: n.w, eases: n.is(EASING), wakes: n.wakes, px: b.change_px(n, n.reach, d), seen: b.sees(n.cell, &n.bx), tris: n.net.max(0.0) as u32 });
    }
}

/// Tries [`absent`] itself: takes groups that stand in view away, one at a time, with nothing finer on them, and puts each back.
/// With `coarser`, while far less is loaded for than is shown. Returns how many it took, and for how many exactly that one
/// was found on top of what is missing anyway.
pub fn finds_each(b: &mut Brain, most: u32, coarser: bool) -> [u32; 2] {
    let kept = (b.soft_load, b.soft_seen);
    if coarser {
        let less = b.soft_at(4.0);
        (b.soft_load, b.soft_seen) = (less, less);
    }
    let all = |b: &Brain| {
        let mut v = Vec::new();
        gaps(b, |who, _| v.push(who));
        v
    };
    let before = all(b);
    let mut out = [0; 2];
    for id in 0..b.nodes.len() {
        let n = b.nodes[id];
        if out[0] == most || !n.is(USED) || !n.is(ON) || n.is(FIXED) || n.kids != 0 || !b.sees(n.cell, &n.bx) {
            continue;
        }
        let at = b.local(n.cell);
        let far = b.far(&b.soft, [n.reach, n.cap], true).min(b.held(&n)) * 0.85;
        let d = b.nearest(at, n.cell, n.group, false).from(box_dist(at, &n.bx), far);
        let hangs = n.parents().iter().map(|&p| &b.nodes[(p >> 5) as usize]).any(|p| p.is(ON) && !p.is(FIXED));
        if !hangs || d >= far {
            continue;
        }
        let of = key(n.cell, n.group);
        b.by_key.remove(of);
        n.parents().iter().for_each(|&p| b.nodes[(p >> 5) as usize].kids &= !(1 << (p & 31)));
        let now = all(b);
        out[0] += 1;
        out[1] += u32::from(now.len() == before.len() + 1 && now.contains(&[n.cell, n.group]));
        n.parents().iter().for_each(|&p| b.nodes[(p >> 5) as usize].kids |= 1 << (p & 31));
        b.by_key.insert(of, id as u32);
    }
    assert_eq!(all(b), before, "each is back");
    (b.soft_load, b.soft_seen) = kept;
    out
}

/// Calls `found` with the cell, the group and the pixels of each.
fn gaps(b: &Brain, mut found: impl FnMut([u32; 2], f32)) {
    let mut done = std::collections::HashSet::new();
    let mut look = |cell: u32, k: &ChildRef, up: &Node| {
        let (at, bx) = (b.local(cell), k.bounds());
        let (reach, cap) = b.reach_of(cell, k, up.reach, up.cap);
        let held = b.seats.held(b.places[cell as usize].content, Needing::of(k), tighter(up.tight));
        // By what is shown. Asking what is loaded for as well would excuse whatever isn't.
        let far = b.far(&b.soft, [reach, cap], true).min(held) * 0.9;
        let least = if k.tier & (MODEL | crate::meta::COPIES) != 0 { b.nearest(at, cell, k.group, false) } else { crate::nearest::Least::BOX };
        let d = least.from(box_dist(at, &bx), far);
        if b.sees(cell, &bx) && d < far && b.by_key.get(key(cell, k.group)).is_none() && done.insert([cell, k.group]) {
            found([cell, k.group], b.cfg.limit_px * b.whole(reach) / d.max(1.0));
        }
    };
    for (id, n) in b.nodes.iter().enumerate().filter(|(_, n)| n.is(USED)) {
        if n.is(FIXED) {
            let Some(block) = id.checked_sub(b.supers as usize) else { continue };
            for (bit, &cell) in b.members[block].iter().enumerate() {
                let top = b.zones[b.places[cell as usize].content as usize].top;
                if n.kids >> bit & 1 == 0 && top.pages > 0 {
                    look(cell, &top, n);
                }
            }
        } else if n.is(ON) {
            let a = &b.pages.assets[n.asset as usize];
            let mut list = a.kids;
            for bit in 0..if a.has_record { usize::from(a.kids_n) } else { 0 } {
                let k = b.kid_lists.step(&mut list, bit);
                if n.kids >> bit & 1 == 0 {
                    look(n.cell, &k, n);
                }
            }
        }
    }
}

/// What the streamer reckons with in the picture as it is: triangles in groups of 96, and triangles.
pub fn reckons(b: &Brain) -> [f32; 2] {
    b.sizes.expected
}

/// As if the graphics card had counted this part of what the streamer reckons is in view.
pub fn card(b: &mut Brain, part: f32) {
    let real = b.sizes.expected.map(|e| e * part);
    b.drawn(real[0] / 96.0, real[1], false);
}

/// Why groups that a zone's own shader draws lack their near pages: nobody holds them (and of those, how many are wanted at
/// this distance), or they are queued, sent or held, or lost. Groups, not pages: in view and outside.
pub fn near_why(b: &Brain) -> [[u32; 5]; 2] {
    let mut out = [[0; 5]; 2];
    for n in b.nodes.iter().filter(|n| n.is(USED) && n.is(ON) && !n.is(FIXED)) {
        if !b.lacks_near(n, b.shown_at(n)) {
            continue;
        }
        let near = b.pages.table.get(b.pages.assets[n.asset as usize].key ^ u64::from(NEAR)).map(|i| &b.pages.assets[i as usize]);
        let Some((i, _)) = b.near_ref(n.asset) else { continue };
        let why = match near {
            None => 0,
            Some(_) if !n.tex_on.has(i as usize) => 1,
            Some(m) if m.lost => 4,
            Some(m) if m.state == State::Queued => 2,
            Some(_) => 3,
        };
        out[usize::from(!b.bare_in_view(n))][why] += 1;
    }
    out
}

/// What should stand somewhere and doesn't.
#[derive(Debug, Default)]
pub struct Early {
    /// Batches with copies that end with distance, of which some are nearer than where the first of them may leave: in view, and elsewhere.
    pub stand: [u32; 2],
    /// Those of them that aren't on.
    pub gone: [u32; 2],
    /// Those in view: zone and group, how far off the clump is and where its copies begin to leave.
    pub which: Vec<(u32, u32, f32, f32)>,
    /// How many dots wide the largest copy in view of each of those is, the largest first.
    pub dots: Vec<f32>,
}

impl Early {
    /// How many are missing in view, how many of them are over ten dots wide, and the width of the largest.
    pub fn sizes(&self) -> (u32, usize, f32) {
        (self.gone[0], self.dots.iter().filter(|d| **d > 10.0).count(), self.dots.first().copied().unwrap_or(0.0))
    }
}

/// Why isn't a batch on? The way up from it: each line is a group, then what it hangs from that isn't fully on, up to the first that is.
pub fn why_early(b: &Brain, cell: u32, group: u32) -> String {
    let mut out = String::new();
    let mut at = vec![(cell, group, 0)];
    let mut told = std::collections::HashSet::new();
    while let Some((cell, group, deep)) = at.pop() {
        if !told.insert(group) || deep > 6 {
            continue;
        }
        let here = b.local(cell);
        let ups: Vec<u32> = match b.by_key.get(key(cell, group)) {
            Some(id) => {
                let n = &b.nodes[id as usize];
                let away = box_dist(here, &n.bx).max(b.nearest(here, cell, group, false).near);
                let kind = if n.is(COPIES) { "batch" } else if b.costs[b.places[cell as usize].content as usize].is_model(group) { "form" } else { "land" };
                let room = if b.sizes.no_room(b.cfg.view_tris, b.cfg.lists_drop) { ", the list has no room" } else { "" };
                let _ = std::fmt::Write::write_fmt(&mut out, format_args!("\n      {}{kind} {group}: page {:?}, on {}, weight {:.2}, {away:.0} m off, wanted within {:.0} m, reach {:.0}, cap {:.0}, linked {} of {}{room}", "  ".repeat(deep),
                    b.pages.assets[n.asset as usize].state, n.is(ON), n.w, b.far(&b.soft, [n.reach, n.cap], !n.is(UNSEEN)), n.reach, n.cap, n.linked, n.need));
                if n.is(ON) && n.w == 1.0 { continue; }
                for (g, mut why) in b.waits_for(n) {
                    if let Some(up) = b.by_key.get(key(cell, g)) {
                        why = format!("{why}; {}", b.explains(up, group));
                    }
                    let _ = std::fmt::Write::write_fmt(&mut out, format_args!("\n      {}WAITS for {g}: {why}", "  ".repeat(deep)));
                    at.push((cell, g, deep + 1));
                }
                n.parents().iter().map(|&p| p >> 5).collect()
            }
            None => {
                let ups: Vec<u32> = (0..b.nodes.len()).filter(|&i| b.nodes[i].is(USED) && !b.nodes[i].is(FIXED) && b.nodes[i].cell == cell && finer(b, i).any(|(_, k, _)| k.group == group)).map(|i| i as u32).collect();
                let wants = ups.first().map(|&i| {
                    let n = &b.nodes[i as usize];
                    let (_, k, reach) = finer(b, i as usize).find(|(_, k, _)| k.group == group).expect("found above");
                    let cap = b.reach_of(cell, &k, n.reach, n.cap).1;
                    format!("{:.0} m off, wanted within {:.0} m, reach {reach:.0}, cap {cap:.0}", box_dist(here, &k.bounds()).max(b.nearest(here, cell, group, false).near), b.far(&b.soft, [reach, cap], true))
                });
                let _ = std::fmt::Write::write_fmt(&mut out, format_args!("\n      {}{group}: nobody asked for it, {}", "  ".repeat(deep), wants.unwrap_or_else(|| "and what it hangs from isn't there either".into())));
                ups
            }
        };
        let mut off: Vec<u32> = ups.iter().copied().filter(|&p| { let p = &b.nodes[p as usize]; !p.is(ON) || p.w < 1.0 }).collect();
        // None is off: the first of them says so.
        if off.is_empty() { off.extend(ups.first()); }
        at.extend(off.iter().map(|&p| (cell, b.nodes[p as usize].group, deep + 1)));
    }
    out
}

/// What a picture asks the card to draw, in triangles, by what the files say of their shapes. Nothing hides behind anything here, no
/// cluster turns its back, and plants of fields aren't in it.
#[derive(Debug, Default)]
pub struct Asked {
    /// Land by kind of zone and by how far off it begins: up to 50, 150, 400 and 1,000 m, and beyond.
    pub lands: Vec<([u32; 2], f32)>,
    pub land: f32,
    pub copies: f32,
    /// The copies if each had its coarsest shape: no detail given up brings them below that.
    pub least: f32,
    /// Copies by content and curve: triangles, and how many stand. The dearest first.
    pub by: Vec<([u32; 2], f32, f32)>,
    /// Places in view of which not even the coarsest shape is drawn.
    pub bare: Vec<u32>,
}

pub fn asked(b: &Brain) -> Asked {
    let mut out = Asked::default();
    let soft = b.softness_of_models();
    let mut by: HashMap<[u32; 2], [f32; 2]> = HashMap::new();
    let mut lands: HashMap<[u32; 2], f32> = HashMap::new();
    for (i, n) in b.nodes.iter().enumerate().filter(|(_, n)| n.is(USED) && n.is(ON) && !n.is(FIXED) && b.sees(n.cell, &n.bx)) {
        let content = b.places[n.cell as usize].content;
        let costs = &b.costs[content as usize];
        let Some(g) = costs.groups.get(n.group as usize) else { continue };
        if g.clumps == 0 {
            if g.model == 0 {
                // What finer groups draw in its place is theirs.
                let gone: u32 = finer(b, i).filter(|(bit, ..)| n.kids_on >> bit & 1 == 1).map(|(_, k, _)| k.coarse_tris()).sum();
                out.land += n.tris as f32 - gone as f32;
                let away = box_dist(b.local(n.cell), &n.bx);
                let band = [50.0, 150.0, 400.0, 1000.0, f32::MAX].iter().position(|m| away < *m).unwrap_or(4);
                *lands.entry([content, band as u32]).or_default() += n.tris as f32 - gone as f32;
            }
            continue;
        }
        let at = b.local(n.cell);
        for c in costs.clumps.iter().skip(g.first_clump as usize).take(usize::from(g.clumps)) {
            let to: crate::pos::V3 = std::array::from_fn(|k| c.at[k] - at[k]);
            if !b.sizes.in_view(to, c.radius) {
                continue;
            }
            let curve = costs.curves.get(c.curve);
            let sum = by.entry([content, c.curve]).or_default();
            for d in c.spread(len(to)) {
                let copies = c.count / 3.0 * c.stand(d);
                // As `count_copies` reckons it: which error at full detail is seen as far as that. Near by nothing goes.
                let (d, start, whole) = (d.max(0.01).log2(), soft.start.log2(), crate::brain::WHOLE_WITHIN.log2());
                let own = d - soft.all.log2();
                let own = if own > start { (2.0 * own - start).min(own + soft.far) } else { own };
                let own = own.min(if d > whole { whole + (d - whole) / crate::brain::NEAR_POWER } else { d });
                let now = crate::costs::cost(curve, own - b.reach.log2() - c.big)[1];
                let least = crate::costs::cost(curve, f32::MAX)[1];
                *sum = [sum[0] + copies * now, sum[1] + copies];
                out.copies += copies * now;
                out.least += copies * least;
            }
        }
    }
    out.by = by.into_iter().map(|(who, [tris, copies])| (who, tris, copies)).collect();
    out.by.sort_by(|a, b| b.1.total_cmp(&a.1));
    out.lands = lands.into_iter().collect();
    out.lands.sort_by(|a, b| b.1.total_cmp(&a.1));
    let first = (b.supers + b.blocks) as usize;
    out.bare = (0..b.places.len() as u32).filter(|&c| {
        let z = &b.zones[b.places[c as usize].content as usize];
        let stands = b.entries[first + c as usize].slot != NO_SLOT || b.by_key.get(key(c, z.top.group)).is_some_and(|id| b.nodes[id as usize].is(ON));
        !stands && b.sees(c, &z.bounds)
    }).collect();
    out
}

/// What a batch of an open zone places, a line for each clump: which shape, how far off it is, where it ends, and which stand-in the
/// streamer thinks it has.
pub fn placed(b: &Brain, group: u32) -> Vec<String> {
    let mut out = Vec::new();
    for (cell, place) in (0u32..).zip(&b.places) {
        let (costs, at) = (&b.costs[place.content as usize], b.local(cell));
        if b.by_key.get(key(cell, group)).is_none() {
            continue;
        }
        let Some(k) = costs.groups.get(group as usize) else { continue };
        let stays = b.staying.get(place.content as usize).and_then(|s| s.get(group as usize)).copied();
        let mut all: Vec<_> = costs.clumps.iter().skip(k.first_clump as usize).take(usize::from(k.clumps)).collect();
        all.sort_by(|a, b| b.radius.total_cmp(&a.radius));
        for c in all.iter().take(4) {
            let from = |p: &[f32; 3]| len(std::array::from_fn(|k| p[k] - c.at[k]));
            let stood = costs.stood_for(group).iter().any(|f| f.model == c.curve);
            let by = costs.clumps.iter().filter(|p| p.gone_at <= 0.0 && p.thin_from > 0.0 && stood && (0.999..=1.112).contains(&(c.thin_from / p.thin_from)) && from(&p.at) <= c.radius + p.radius);
            let by: Vec<String> = by.take(3).map(|p| format!("shape {} from {:.0} m, radius {:.1}, {:.0} m beside it", p.curve, p.thin_from, p.radius, from(&p.at))).collect();
            out.push(format!("place {cell} {}: shape {} size {:.2} radius {:.1}, {:.0} m off, ends {:.0} to {:.0}, rides {}, stays {stays:?}, stand-in {stood} {by:?}", place.content, c.curve, c.big, c.radius, len(std::array::from_fn(|k| c.at[k] - at[k])), c.thin_from, c.gone_at, c.rides));
        }
    }
    out
}

/// Last shapes of models that aren't on, though one of their own copies is in the view and nearer than its end: how many there should be, how
/// many are missing, and the pages of all that should be there.
pub fn forms(b: &Brain) -> [u32; 3] {
    let mut out = [0; 3];
    for (cell, place) in (0u32..).zip(&b.places) {
        let Some(&top) = b.by_key.get(key(cell, b.zones[place.content as usize].top.group)).as_ref() else { continue };
        if !b.nodes[top as usize].is(ON) {
            continue;
        }
        let costs = &b.costs[place.content as usize];
        for g in (0..costs.groups.len() as u32).filter(|&g| b.stands[place.content as usize].top_of(g) > 0) {
            if b.of_last_shape(cell, g).is_none_or(|own| own.until >= 0.0) || b.balls_of(cell, g).is_none_or(|mut all| !all.any(|(c, radius)| b.sizes.in_view(c, radius))) {
                continue;
            }
            let node = b.by_key.get(key(cell, g)).map(|id| &b.nodes[id as usize]);
            out[0] += 1;
            out[1] += u32::from(node.is_none_or(|n| !n.is(ON)));
            out[2] += node.map_or(0, |n| u32::from(n.pages));
        }
    }
    out
}

/// Nothing coarser stands for copies that end with distance. So nearer than that their batch has to be on, however little detail there is:
/// without it flights of stairs, the shells of towers and trains are missing, and not just plain. For when the camera rests.
pub fn ends_early(b: &Brain) -> Early {
    let mut out = Early::default();
    // How large each shape is, by the tightest clump of it: a clump holds its copies, and says their size as a power of two. Asked here
    // anew, and not of `Brain::staying`, which is what is tested.
    let mut sizes: HashMap<u32, Vec<f32>> = HashMap::new();
    for (cell, place) in (0u32..).zip(&b.places) {
        // A zone that isn't open shows its far shape, with all that stands on it.
        if b.by_key.get(key(cell, b.zones[place.content as usize].top.group)).is_none_or(|id| !b.nodes[id as usize].is(ON)) {
            continue;
        }
        let (costs, at) = (&b.costs[place.content as usize], b.local(cell));
        let balls = sizes.entry(place.content).or_insert_with(|| {
            let mut out = vec![f32::MAX; costs.curves.len()];
            for c in &costs.clumps {
                let b = &mut out[c.curve as usize];
                *b = b.min(c.radius / c.big.exp2());
            }
            out
        });
        // Only what has to stay: copies from 0.8 m on, without a stand-in.
        let stays = |g: u32, c: &crate::costs::Clump| balls[c.curve as usize] * c.big.exp2() >= 0.8 && !costs.stood_for(g).iter().any(|f| f.model == c.curve);
        for (g, k) in (0u32..).zip(&costs.groups).filter(|(_, k)| k.clumps > 0) {
            let all = costs.clumps.get(k.first_clump as usize..k.first_clump as usize + usize::from(k.clumps)).unwrap_or_default();
            let near = all.iter().filter(|c| c.gone_at > 0.0 && c.rides == 0 && stays(g, c)).filter_map(|c| {
                let away = len(std::array::from_fn(|k| c.at[k] - at[k])) + c.radius;
                (away < c.thin_from.min(c.gone_at)).then_some((away, c))
            });
            let near: Vec<_> = near.collect();
            let in_view = |c: &crate::costs::Clump| b.sees(cell, &std::array::from_fn(|k| if k < 3 { c.at[k] - c.radius } else { c.at[k - 3] + c.radius }));
            // From the near side of the clump, so that it is never told too small.
            let wide = |away: f32, c: &crate::costs::Clump| balls[c.curve as usize] * c.big.exp2() * b.rows[0] / (0.5 * b.cfg.fov_y).tan() / (away - 2.0 * c.radius).max(1.0);
            let dots = near.iter().filter(|(_, c)| in_view(c)).map(|(away, c)| wide(*away, c)).fold(0.0, f32::max);
            let near = near.into_iter();
            let mut near: Vec<(bool, f32, f32)> = near.map(|(away, c)| (b.sees(cell, &std::array::from_fn(|k| if k < 3 { c.at[k] - c.radius } else { c.at[k - 3] + c.radius })), away, c.thin_from)).collect();
            // One in view counts for the batch.
            near.sort_by(|a, b| b.0.cmp(&a.0).then(a.1.total_cmp(&b.1)));
            let Some(&(seen, away, end)) = near.first() else { continue };
            let i = usize::from(!seen);
            out.stand[i] += 1;
            if b.by_key.get(key(cell, g)).is_none_or(|id| !b.nodes[id as usize].is(ON)) {
                out.gone[i] += 1;
                if seen {
                    out.which.push((cell, g, away, end));
                    out.dots.push(dots);
                }
            }
        }
    }
    out.which.sort_by(|a, b| (a.2 / a.3).total_cmp(&(b.2 / b.3)));
    out.dots.sort_by(|a, b| b.total_cmp(a));
    out
}
