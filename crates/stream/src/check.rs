//! Checks that the picture is whole. They look at the imitation GPU, not at the brain's own
//! notes, so a mistake in the brain can't hide itself.

use crate::brain::{BLOCK_RECORD, BLOCK_TRIS, Brain, COPIES, DrawEntry, EASING, FIXED, GROW_WAY, NEAR_LACKS, NO_CAP, NO_SLOT, Node, ON, PAGE, SUPER_RECORD, USED, ZONE_RECORD, ZONE_TRIS, key};
use crate::layout::mix;
use crate::meta::{ChildRef, MODEL, NEAR};
use crate::seats::{Needing, RUNGS, tighter};
use crate::pool::State;
use crate::pos::{Box3, WorldPos, box_dist, len, scale};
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
            let holds = gpu.tile_slots[usize::from(slot)];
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
                let (has, should) = (gpu.near[usize::from(slot)], near.map_or(NEAR_LACKS, |a| a.slots[part]));
                if has != should {
                    return Err(format!("slot {slot} has near page {has}, not {should}"));
                }
                let want = Held { content: (shape.key >> 32) as u32, group: shape.key as u32 | NEAR, part: part as u8, full: true };
                if should != NEAR_LACKS && gpu.slots[usize::from(should)] != want {
                    return Err(format!("near page {should} holds {:?} and not {want:?}", gpu.slots[usize::from(should)]));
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
        let h = gpu.slots[usize::from(e.slot)];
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
            if seat.is_none_or(|&s| seats[usize::from(s)].0 != content) {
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
            tile_refs += n.tex_on.count_ones();
            if n.is(ON) && a.state != State::Live {
                return bad("on, but its pages aren't loaded");
            }
            if a.key != u64::from(b.places[n.cell as usize].content) << 32 | u64::from(n.group) {
                return bad("points at someone else's pages");
            }
        }
        if n.is(ON) && n.linked != n.need {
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
            if a.refs > 0 { needed += u32::from(a.n) } else { spare += u32::from(a.n) }
            slots += usize::from(a.copied);
        }
        if what == "page" {
            needed += b.far_shape_pages();
            slots += b.far_shape_pages() as usize;
        }
        if (needed, spare) != (pool.needed, pool.spare) {
            return Err(format!("{what}s: needed {needed} and spare {spare}, but counted {} and {}", pool.needed, pool.spare));
        }
        let all = if what == "page" { b.cfg.page_slots } else { b.cfg.tile_slots } as usize;
        if slots + pool.slots.free() + pool.slots.waiting() != all {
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
        (bit as u32, k, b.reach_of(&k, n.reach, n.cap).0)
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
        let mut at = a.tex;
        for i in 0..usize::from(a.tex_n) {
            let t = b.tex_lists.step(&mut at, i);
            let Some(h) = b.tiles.table.get(crate::brain::key(content, t.block)).filter(|_| !t.is_near() && n.tex_on >> i & 1 == 1) else { continue };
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
        let mut at = a.tex;
        for i in 0..usize::from(a.tex_n) {
            let t = b.tex_lists.step(&mut at, i);
            if !t.is_near() && n.tex_on >> i & 1 == 1 {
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
        let mut at = a.tex;
        for i in 0..usize::from(a.tex_n) {
            let t = b.tex_lists.step(&mut at, i);
            let Some(h) = b.tiles.table.get(crate::brain::key(content, t.block)).filter(|_| !t.is_near() && n.tex_on >> i & 1 == 1) else { continue };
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
        let sort = if !n.is(COPIES) { 0 } else if n.cap != NO_CAP { 1 } else { 2 };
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
    let model = |n: &Node| n.cap != NO_CAP;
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
        let at = b.local(n.cell);
        if b.lacks_near(n, box_dist(at, &n.bx).max(b.nearest(at, n.cell, n.group, false))) {
            let bare = finer(b, i).next().is_none() || finer(b, i).any(|(bit, k, _)| n.kids_on >> bit & 1 == 0 && b.sees(n.cell, &k.bounds()));
            out[usize::from(!(bare && b.sees(n.cell, &n.bx)))] += u32::from(n.pages);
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
        let d = box_dist(at, &n.bx).max(b.nearest(at, n.cell, n.group, false));
        if b.sees(n.cell, &n.bx) && d < b.far(&b.soft, [n.reach, n.cap], true).min(b.held(n)) * 0.9 {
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

/// Calls `found` with the cell, the group and the pixels of each.
fn gaps(b: &Brain, mut found: impl FnMut([u32; 2], f32)) {
    let mut done = std::collections::HashSet::new();
    let mut look = |cell: u32, k: &ChildRef, up: &Node| {
        let (at, bx) = (b.local(cell), k.bounds());
        let d = box_dist(at, &bx).max(if k.tier & MODEL != 0 { b.nearest(at, cell, k.group, false) } else { 0.0 });
        let (reach, cap) = b.reach_of(k, up.reach, up.cap);
        let held = b.seats.held(b.places[cell as usize].content, Needing::of(k), tighter(up.tight));
        let far = b.far(&b.soft, [reach, cap], true).min(held);
        if b.sees(cell, &bx) && d < far * 0.9 && b.by_key.get(key(cell, k.group)).is_none() && done.insert([cell, k.group]) {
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

/// The tiles that what is in view would wear if all were as sharp as this picture can show: how many are there, and all.
pub fn sharp_in_view(b: &Brain) -> [u32; 2] {
    let share = (b.cfg.rows / (2.0 * (b.cfg.fov_y * 0.5).tan()) / (format::lod::K_OVER_LIMIT * 1.7)).min(1.0);
    let mut due: HashMap<u64, (bool, u32)> = HashMap::new();
    for n in b.nodes.iter().filter(|n| n.is(USED) && n.is(ON) && !n.is(FIXED) && b.sees(n.cell, &n.bx)) {
        let content = b.places[n.cell as usize].content;
        if n.group == b.zones[content as usize].top.group {
            continue;
        }
        let at = b.local(n.cell);
        let d = box_dist(at, &n.bx).max(b.nearest(at, n.cell, n.group, false));
        let a = &b.pages.assets[n.asset as usize];
        let mut list = a.tex;
        for i in 0..usize::from(a.tex_n) {
            let t = b.tex_lists.step(&mut list, i);
            if t.is_near() || t.tiles & crate::meta::SKY != 0 || d >= (t.reach * share).min(n.reach) {
                continue;
            }
            let key = crate::brain::key(content, t.block);
            let live = n.tex_on >> i & 1 == 1 && b.tiles.table.get(key).is_some_and(|h| b.tiles.assets[h as usize].state == State::Live);
            let e = due.entry(key).or_insert((false, t.count()));
            e.0 |= live;
        }
    }
    due.values().fold([0; 2], |[have, all], &(live, n)| [have + if live { n } else { 0 }, all + n])
}

/// The land in view against full detail, by how far away it is: to 30 m, 100, 300, 1,000, 3,000, and further. How much of
/// the picture it takes up, roughly, how many pixels it is wrong by on average, and the most.
pub fn bands(b: &Brain) -> [[f32; 3]; 6] {
    let mut out = [[0.0f32; 3]; 6];
    for (id, n) in b.nodes.iter().enumerate().filter(|(_, n)| n.is(USED) && n.is(ON) && !n.is(FIXED) && !n.is(COPIES) && b.sees(n.cell, &n.bx)) {
        let at = b.local(n.cell);
        for (bit, k, reach) in finer(b, id).filter(|(_, k, _)| k.tier & crate::meta::MODEL == 0) {
            if n.kids_on >> bit & 1 == 1 {
                continue;
            }
            let bx = k.bounds();
            let d = box_dist(at, &bx).max(b.nearest(at, n.cell, k.group, false));
            let by = b.cfg.limit_px * reach / d.max(0.05);
            let size = (0..3).map(|i| (bx[i + 3] - bx[i]).powi(2)).sum::<f32>().sqrt() * 0.5;
            let share = (size / d.max(size)).powi(2);
            let band = [30.0, 100.0, 300.0, 1000.0, 3000.0].iter().take_while(|m| d > **m).count();
            let o = &mut out[band];
            o[0] += share;
            o[1] += share * by;
            o[2] = o[2].max(by);
        }
    }
    let all = out.iter().map(|o| o[0]).sum::<f32>().max(1.0e-6);
    out.map(|o| [100.0 * o[0] / all, o[1] / o[0].max(1.0e-6), o[2]])
}

/// The group in view that is off by the most pixels: its cell and number.
pub fn worst_of(b: &Brain) -> Option<([u32; 2], f32)> {
    let mut out: Option<([u32; 2], f32)> = None;
    for n in b.nodes.iter().filter(|n| n.is(USED) && !n.is(FIXED)) {
        let at = b.local(n.cell);
        let d = box_dist(at, &n.bx).max(b.nearest(at, n.cell, n.group, false));
        if b.sees(n.cell, &n.bx) && d < b.far(&b.soft, [n.reach, n.cap], true).min(b.held(n)) * 0.9 {
            let by = if n.is(ON) { 1.0 - n.w } else { 1.0 } * b.change_px(n, n.reach, d);
            if out.is_none_or(|(_, most)| by > most) {
                out = Some(([n.cell, n.group], by));
            }
        }
    }
    out
}

/// All about one group: is it there, how far off, what does it wait for.
pub fn tell_group(b: &Brain, [cell, group]: [u32; 2]) -> String {
    let Some((id, n)) = b.nodes.iter().enumerate().find(|(_, n)| n.is(USED) && !n.is(FIXED) && n.cell == cell && n.group == group) else {
        return "no node".into();
    };
    let at = b.local(n.cell);
    let d = box_dist(at, &n.bx).max(b.nearest(at, n.cell, n.group, false));
    let part = |a: &crate::pool::Asset| format!("{:?}{} due {:.2} rank {:.2} asked {:.2} ago", a.state, if a.lost { " LOST" } else { "" }, a.need_at - b.now, a.rank, b.now - a.asked_at);
    let a = &b.pages.assets[n.asset as usize];
    let near = b.pages.table.get(a.key ^ u64::from(NEAR)).map_or("none".into(), |m| part(&b.pages.assets[m as usize]));
    format!(
        "{} {} w {:.2} at {d:.0} m, drawn within {:.0}, loaded within {:.0} (in view {:.0}), {} pages: {}; near pages: {near}",
        if b.sees(n.cell, &n.bx) { "in view" } else { "OUT of view" },
        if n.is(ON) { "on" } else { "OFF" },
        n.w,
        b.far(&b.soft, [n.reach, n.cap], true).min(b.held(n)),
        b.loads_from([n.reach, n.cap], !n.is(crate::brain::UNSEEN)).min(b.held(n)),
        b.loads_from([n.reach, n.cap], true).min(b.held(n)),
        a.n,
        part(a),
    ) + &format!(" #{id}")
}

/// What waits in the line and before it: pages and tiles queued, in memory waiting for their copy.
pub fn waiting(b: &Brain) -> [u32; 4] {
    let mut out = [0; 4];
    for (k, p) in [&b.pages, &b.tiles].into_iter().enumerate() {
        for a in &p.assets {
            match a.state {
                State::Queued => out[k] += u32::from(a.n),
                State::Held => out[2 + k] += u32::from(a.n),
                _ => {}
            }
        }
    }
    out
}

/// The gaps, one by one, and how many there are.
pub fn absent_each(b: &Brain, mut found: impl FnMut([u32; 2], f32)) -> ([u32; 2], f32) {
    let (mut count, mut most) = (0, 0.0f32);
    gaps(b, |g, by| {
        (count, most) = (count + 1, by.max(most));
        found(g, by);
    });
    ([count; 2], most)
}

pub fn lead(_: &Brain) -> f32 {
    0.0
}

/// One gap: what it is and where.
#[derive(Clone, Copy, Debug)]
pub struct Absent {
    pub who: [u32; 2],
    pub px: f32,
    /// Degrees of its middle from the picture's edge inwards, the degrees of its half width, and metres.
    pub inside: f32,
    pub wide: f32,
    pub away: f32,
    pub tier: u8,
    pub model: bool,
    pub pages: u8,
    /// The coarser group: when it came on, in frames ago, and whether it waits to be looked at.
    pub up_on: u32,
    pub up_due: bool,
    /// Seconds since this one was last let go, if it ever was.
    pub gone: Option<f64>,
}

/// With `loads`, only what is also meant to be loaded now; without, all that the picture's own detail asks for.
pub fn absent_where(b: &Brain, loads: bool) -> Vec<Absent> {
    let mut out = Vec::new();
    let mut done = std::collections::HashSet::new();
    for (id, n) in b.nodes.iter().enumerate().filter(|(_, n)| n.is(USED) && n.is(ON) && !n.is(FIXED)) {
        let a = &b.pages.assets[n.asset as usize];
        let mut list = a.kids;
        for bit in 0..if a.has_record { usize::from(a.kids_n) } else { 0 } {
            let k = b.kid_lists.step(&mut list, bit);
            if n.kids >> bit & 1 == 1 {
                continue;
            }
            let (at, bx) = (b.local(n.cell), k.bounds());
            let model = k.tier & MODEL != 0;
            let d = box_dist(at, &bx).max(if model { b.nearest(at, n.cell, k.group, false) } else { 0.0 });
            let (reach, cap) = b.reach_of(&k, n.reach, n.cap);
            let held = b.seats.held(b.places[n.cell as usize].content, Needing::of(&k), tighter(n.tight));
            let far = b.far(&b.soft, [reach, cap], true).min(if loads { b.far(&b.soft_load, [reach, cap], true) } else { f32::MAX }).min(held);
            let key = key(n.cell, k.group);
            if b.sees(n.cell, &bx) && d < far * 0.9 && b.by_key.get(key).is_none() && done.insert([n.cell, k.group]) {
                let c: [f32; 3] = std::array::from_fn(|i| (bx[i] + bx[i + 3]) * 0.5 - at[i]);
                let half = 0.5 * len(std::array::from_fn(|i| bx[i + 3] - bx[i]));
                out.push(Absent {
                    who: [n.cell, k.group],
                    px: b.cfg.limit_px * b.whole(reach) / d.max(1.0),
                    inside: b.sizes.inside(c),
                    wide: (half / len(c).max(0.01)).min(1.0).asin().to_degrees(),
                    away: d,
                    tier: k.tier & !(MODEL | crate::meta::COPIES),
                    model,
                    pages: k.pages,
                    up_on: b.frame.saturating_sub(n.on_at),
                    up_due: b.want_due.has(id as u32),
                    gone: b.churn.as_ref().and_then(|c| c.gone.get(&key)).map(|t| b.now - t),
                });
            }
        }
    }
    out
}

/// What the steering holds to now: the steps down that are aimed at, shown, and loaded for, the detail behind the camera, and the groups in line.
pub fn steering(b: &Brain) -> [f32; 7] {
    [b.aims, b.down, b.loads, b.winners.behind, b.stats.margin, b.fullest(3), b.want_due.len() as f32]
}

/// Tries [`absent`] itself: takes groups that stand in view away, one at a time, with nothing finer on them, and puts each back.
/// With `coarser`, while far less is loaded for than is shown. Returns how many it took, and for how many exactly that one
/// was found on top of what is missing anyway; then the same by a counter that asks only for what is loaded for.
pub fn finds_each(b: &mut Brain, most: usize, coarser: bool) -> [u32; 3] {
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
    let (before, before_loads) = (all(b), absent_where(b, true).len());
    let mut out = [0; 3];
    for id in 0..b.nodes.len() {
        let n = b.nodes[id];
        if out[0] as usize == most || !n.is(USED) || !n.is(ON) || n.is(FIXED) || n.kids != 0 || !b.sees(n.cell, &n.bx) {
            continue;
        }
        let d = box_dist(b.local(n.cell), &n.bx).max(b.nearest(b.local(n.cell), n.cell, n.group, false));
        let up = n.parents().iter().any(|&p| b.nodes[(p >> 5) as usize].is(ON) && !b.nodes[(p >> 5) as usize].is(FIXED));
        if !up || d >= b.far(&b.soft, [n.reach, n.cap], true).min(b.held(&n)) * 0.85 {
            continue;
        }
        let of = key(n.cell, n.group);
        b.by_key.remove(of);
        for &p in n.parents() {
            b.nodes[(p >> 5) as usize].kids &= !(1 << (p & 31));
        }
        let now = all(b);
        out[0] += 1;
        out[1] += u32::from(now.len() == before.len() + 1 && now.contains(&[n.cell, n.group]));
        out[2] += u32::from(absent_where(b, true).len() > before_loads);
        for &p in n.parents() {
            b.nodes[(p >> 5) as usize].kids |= 1 << (p & 31);
        }
        b.by_key.insert(of, id as u32);
    }
    assert_eq!(all(b), before, "all is back");
    (b.soft_load, b.soft_seen) = kept;
    out
}

/// Of what is missing in view: how many, how many whose coarser one isn't drawn, how many of which that one shows nothing at all, and the most
/// pixels and metres across among those; then models, copies, and those that hang from a zone's far shape.
pub fn holes(b: &Brain) -> ([u32; 6], [f32; 2]) {
    let (mut out, mut most) = ([0; 6], [0.0f32; 2]);
    let mut done = std::collections::HashSet::new();
    for n in b.nodes.iter().filter(|n| n.is(USED) && n.is(ON) && !n.is(FIXED)) {
        let a = &b.pages.assets[n.asset as usize];
        let mut list = a.kids;
        for bit in 0..if a.has_record { usize::from(a.kids_n) } else { 0 } {
            let k = b.kid_lists.step(&mut list, bit);
            if n.kids >> bit & 1 == 1 {
                continue;
            }
            let (at, bx) = (b.local(n.cell), k.bounds());
            let d = box_dist(at, &bx).max(if k.tier & MODEL != 0 { b.nearest(at, n.cell, k.group, false) } else { 0.0 });
            let (reach, cap) = b.reach_of(&k, n.reach, n.cap);
            let held = b.seats.held(b.places[n.cell as usize].content, Needing::of(&k), tighter(n.tight));
            let far = b.far(&b.soft, [reach, cap], true).min(held);
            if b.sees(n.cell, &bx) && d < far * 0.9 && b.by_key.get(key(n.cell, k.group)).is_none() && done.insert([n.cell, k.group]) {
                out[0] += 1;
                out[1] += u32::from(n.w <= 0.0);
                if k.coarse == 0 {
                    out[2] += 1;
                    most[0] = most[0].max(b.cfg.limit_px * b.whole(reach) / d.max(1.0));
                    most[1] = most[1].max(len(std::array::from_fn(|i| bx[i + 3] - bx[i])));
                }
                out[3] += u32::from(k.tier & MODEL != 0);
                out[4] += u32::from(k.tier & crate::meta::COPIES != 0);
                out[5] += u32::from(n.group == b.zones[b.places[n.cell as usize].content as usize].top.group);
            }
        }
    }
    (out, most)
}
