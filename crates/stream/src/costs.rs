//! What a zone's shapes cost to draw, for the sweep in `steer.rs`.
//!
//! The land is known group by group. A model isn't: its groups load once, but the graphics card
//! cuts it anew for every copy, by that copy's own distance. So each model gets a curve, what one
//! copy costs at every error allowed, and the copies in a batch are gathered into clumps, one for
//! each model, size and patch of land.

use std::collections::HashMap;

use crate::pos::{V3, len};
use crate::real::{each_segment, half_to_f32};
use format::lod::K_OVER_LIMIT;
use format::{NEVER, NONE, PAGE_SIZE, Page, Segment, Shard, page_kind};

/// Steps of a curve, two to each doubling of the error allowed, from 2^-14 m.
pub const STEPS: usize = 40;
const PER_DOUBLING: f32 = 2.0;
const FIRST: f32 = -14.0;

/// Copies further apart than this many metres don't count as one clump. By `nearest.rs` a model counts by the nearest
/// clump, so whoever stands inside a wide one needs all of its detail, however far off each copy is.
const PATCH: f32 = 48.0;

/// Clusters and triangles of one copy at each step.
pub type Curve = [[f32; 2]; STEPS];

/// From one step of a curve on, what a copy costs, up to the next of the same curve.
#[derive(Clone, Copy, Debug, Default, PartialEq, bytemuck::Pod, bytemuck::Zeroable)]
#[repr(C)]
pub struct Rise {
    pub from: u16,
    /// 1 for the last one of its curve.
    pub last: u16,
    pub costs: [f32; 2],
}

/// The curves of a zone's models. A curve is flat almost everywhere, and many models have the same one, so each is there
/// once, and only where it changes: a zone with 20,000 models had 6.5 MB of them.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Curves {
    /// By model: its first rise.
    first: Vec<u32>,
    rises: Vec<Rise>,
}

impl Curves {
    pub fn of(all: &[Curve]) -> Self {
        let (mut out, mut known) = (Self::default(), HashMap::new());
        for c in all {
            // Equal is what has the same bits.
            let first = *known.entry(c.map(|v| v.map(f32::to_bits))).or_insert_with_key(|bits| {
                let first = out.rises.len();
                let changes = (0..STEPS).filter(|&k| k == 0 || bits[k] != bits[k - 1]);
                out.rises.extend(changes.map(|k| Rise { from: k as u16, last: 0, costs: c[k] }));
                if let Some(r) = out.rises.last_mut() {
                    r.last = 1;
                }
                first as u32
            });
            out.first.push(first);
        }
        out.rises.shrink_to_fit();
        out
    }

    /// How many models have one.
    pub fn len(&self) -> usize {
        self.first.len()
    }
    pub fn is_empty(&self) -> bool {
        self.first.is_empty()
    }

    /// The curve of a model, and whatever comes behind it.
    #[inline]
    pub fn get(&self, model: u32) -> &[Rise] {
        &self.rises[self.first[model as usize] as usize..]
    }

    /// Every curve begins at step 0, goes up from there and ends.
    fn holds(&self) -> bool {
        let r = &self.rises;
        let ends = r.last().is_none_or(|r| r.last == 1) && r.iter().all(|r| (r.from as usize) < STEPS && r.last < 2);
        ends && r.windows(2).all(|w| w[0].last == 1 || w[0].from < w[1].from)
            && self.first.iter().all(|&f| r.get(f as usize).is_some_and(|r| r.from == 0))
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, bytemuck::Pod, bytemuck::Zeroable)]
#[repr(C)]
pub struct GroupCost {
    pub first_clump: u32,
    pub clumps: u16,
    /// 1 for a part of a model that is drawn in copies.
    pub model: u8,
    /// Triangles in a cluster, on average. For a batch whose copies all end with distance: by how many metres at most the foot
    /// of a copy lies outside the ball of its clump. A copy ends by its foot. 255: farther than can be said.
    pub fill: u8,
}

/// Copies of one model that are about the same size and stand together.
#[derive(Clone, Copy, Debug, Default, PartialEq, bytemuck::Pod, bytemuck::Zeroable)]
#[repr(C)]
pub struct Clump {
    /// Holds all of them, in zone metres.
    pub at: V3,
    pub radius: f32,
    pub count: f32,
    pub curve: u32,
    /// Their size, as a power of two.
    pub big: f32,
    /// They thin out from here, and the last is gone there. 0 for never.
    pub thin_from: f32,
    pub gone_at: f32,
    /// The mover that carries all of them, counted from 1. 0: they stand still.
    pub rides: u32,
}

/// The costs of one zone file. Empty if nobody said: then every model counts as one copy.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Costs {
    pub groups: Vec<GroupCost>,
    pub clumps: Vec<Clump>,
    pub curves: Curves,
    /// What stand-ins with a distance stand for: [`Costs::mark`]. Not in the words.
    pub full: Vec<crate::fulls::Full>,
}

/// The two lists of [`Costs`] that say where everything stands.
pub struct Listed<'a> {
    pub groups: &'a [GroupCost],
    pub clumps: &'a [Clump],
}

pub(crate) type Rows = [[f32; 4]; 3];
pub(crate) const STILL: Rows = [[1.0, 0.0, 0.0, 0.0], [0.0, 1.0, 0.0, 0.0], [0.0, 0.0, 1.0, 0.0]];

pub(crate) fn carry(r: &Rows, p: V3) -> V3 {
    std::array::from_fn(|k| r[k][0] * p[0] + r[k][1] * p[1] + r[k][2] * p[2] + r[k][3])
}

/// `a` after `b`.
pub(crate) fn chain(a: &Rows, b: &Rows) -> Rows {
    std::array::from_fn(|k| {
        std::array::from_fn(|c| (0..3).map(|i| a[k][i] * b[i][c]).sum::<f32>() + if c == 3 { a[k][3] } else { 0.0 })
    })
}

pub(crate) fn turned(q: [f32; 4], size: V3, pos: V3) -> Rows {
    let [x, y, z, w] = q;
    let columns = [
        [1.0 - 2.0 * (y * y + z * z), 2.0 * (x * y + w * z), 2.0 * (x * z - w * y)],
        [2.0 * (x * y - w * z), 1.0 - 2.0 * (x * x + z * z), 2.0 * (y * z + w * x)],
        [2.0 * (x * z + w * y), 2.0 * (y * z - w * x), 1.0 - 2.0 * (x * x + y * y)],
    ];
    std::array::from_fn(|k| [columns[0][k] * size[0], columns[1][k] * size[1], columns[2][k] * size[2], pos[k]])
}

/// Where each mover stands at the start of its path.
pub(crate) fn stands(shard: &Shard<'_>) -> Vec<Rows> {
    let mut all: Vec<Rows> = Vec::new();
    for m in shard.movers {
        let own = match shard.clip_keys.get(m.first_key as usize).filter(|_| m.key_count > 0) {
            Some(k) => turned(k.rot, [1.0; 3], k.pos),
            None => STILL,
        };
        let on = usize::try_from(m.parent).ok().and_then(|p| all.get(p)).copied().unwrap_or(STILL);
        all.push(chain(&on, &own));
    }
    all
}

fn step(error: f32) -> f32 {
    ((error.max(1.0e-9).log2() - FIRST) * PER_DOUBLING).clamp(0.0, STEPS as f32)
}

/// What one copy costs where an error of two to the power of `log_error` is allowed, for its own size.
#[inline]
pub fn cost(curve: &[Rise], log_error: f32) -> [f32; 2] {
    let x = ((log_error - FIRST) * PER_DOUBLING).clamp(0.0, (STEPS - 1) as f32);
    let k = (x as usize).min(STEPS - 2);
    let part = x - k as f32;
    let (mut here, mut next) = ([0.0; 2], [0.0; 2]);
    for r in curve {
        if usize::from(r.from) > k + 1 {
            break;
        }
        next = r.costs;
        if usize::from(r.from) <= k {
            here = next;
        }
        if r.last == 1 {
            break;
        }
    }
    std::array::from_fn(|i| here[i] + (next[i] - here[i]) * part)
}

impl Clump {
    /// Three distances that stand for all its copies, a third each, from an eye so far from its middle.
    #[inline]
    pub fn spread(&self, away: f32) -> [f32; 3] {
        let r = self.radius;
        [(away - 0.6 * r).max(0.41 * r), away.max(0.71 * r), (away + 0.6 * r).max(0.91 * r)]
    }
    /// The share of its copies that still stand at a distance.
    #[inline]
    pub fn stand(&self, far: f32) -> f32 {
        if self.gone_at <= 0.0 {
            return 1.0;
        }
        (1.1 * (self.gone_at - far) / (self.gone_at - self.thin_from).max(1.0e-3)).clamp(0.0, 1.0)
    }
}

/// [`Costs`] in the making, from one segment of pages after another, in their order.
pub struct Making {
    /// By group.
    errors: Vec<f32>,
    models: Vec<usize>,
    found: Vec<[u32; 2]>,
    /// By model. What starts and ends to be drawn at each step.
    balls: Vec<[f32; 4]>,
    curves: Vec<Curve>,
    on: Vec<Rows>,
    out: Costs,
    /// The batch, and in it every clump begun.
    open: (u32, Vec<Gathered>),
    /// How far a foot lies outside its copy's ball in that batch. MAX if one of its copies never ends, or rides.
    foot: f32,
}

impl Making {
    pub fn new(shard: &Shard<'_>) -> Self {
        let t = &shard.tables;
        let errors: Vec<f32> = t.groups.iter().map(|g| if g.error >= NEVER { f32::MAX } else { g.error + g.sphere[3] / K_OVER_LIMIT }).collect();
        let balls: Vec<[f32; 4]> = t.models.iter().map(|m| m.sphere).collect();
        Self {
            models: t.groups.iter().map(|g| usize::from(g.model)).collect(),
            found: vec![[0; 2]; errors.len()],
            curves: vec![[[0.0; 2]; STEPS]; balls.len()],
            on: stands(shard),
            out: Costs { groups: vec![GroupCost::default(); errors.len()], ..Costs::default() },
            open: (NONE, Vec::new()),
            foot: 0.0,
            errors,
            balls,
        }
    }

    pub fn add(&mut self, shard: &Shard<'_>, s: &Segment, raw: &[u8]) -> Result<(), String> {
        let bad = |e: format::Error| format!("{e:?}");
        for (page, number) in raw.as_chunks::<PAGE_SIZE>().0.iter().zip(s.first_page..) {
            let e = shard.tables.pages.get(number).ok_or("a page that isn't there")?;
            if e.kind == page_kind::GEOMETRY {
                for c in Page::parse(page).map_err(bad)?.clusters {
                    let g = c.group as usize;
                    let triangles = u32::from(c.triangle_count);
                    self.found[g] = [self.found[g][0] + 1, self.found[g][1] + triangles];
                    let ends = step(self.errors[g]).ceil() as usize;
                    let starts = if c.source == NONE { 0 } else { (step(self.errors[c.source as usize]).ceil() as usize).min(ends) };
                    for (k, by) in [(starts, 1.0), (ends, -1.0)] {
                        if let Some(s) = self.curves[self.models[g]].get_mut(k) {
                            *s = [s[0] + by, s[1] + by * triangles as f32];
                        }
                    }
                }
            } else if e.kind == page_kind::INSTANCES {
                if self.open.0 != e.first_group {
                    self.close();
                    self.open.0 = e.first_group;
                }
                let mover = usize::try_from(Page::header(page).map_err(bad)?.mover).ok().filter(|&m| m < self.on.len());
                let carrier = mover.map_or(STILL, |m| self.on[m]);
                let rides = mover.map_or(0, |m| m as u32 + 1);
                let (runs, placed) = Page::parse_instances(page).map_err(bad)?;
                for r in runs {
                    let ball = self.balls.get(usize::from(r.model)).ok_or("copies of a model that isn't there")?;
                    for i in &placed[usize::from(r.first)..][..usize::from(r.count)] {
                        let [x, y, z] = i.rot.map(|v| f32::from(v) / 32_767.0);
                        let w = (1.0 - x * x - y * y - z * z).max(0.0).sqrt();
                        let size = i.scale.map(half_to_f32);
                        let rows = chain(&carrier, &turned([x, y, z, w], size, i.pos));
                        let big = size.into_iter().fold(0.0, f32::max).max(1.0e-3);
                        let at = carry(&rows, [ball[0], ball[1], ball[2]]);
                        let like = Like { model: u32::from(r.model), patch: [0; 2], octave: (big.log2() * 2.0).round() as i32, thins: [r.thin_from.to_bits(), r.gone_at.to_bits()], rides };
                        gather(&mut self.open.1, like, at, ball[3] * big, big.log2());
                        // A foot at the ball's edge or inside it is never farther off than that.
                        let out = len(std::array::from_fn(|k| i.pos[k] - at[k])) - ball[3] * big;
                        let ends = r.gone_at > 0.0 && rides == 0;
                        self.foot = if ends { self.foot.max(out) } else { f32::MAX };
                    }
                }
            }
        }
        Ok(())
    }

    fn close(&mut self) {
        if let Some(g) = self.out.groups.get_mut(self.open.0 as usize) {
            g.fill = self.foot.ceil() as u8; // at most 255
        }
        self.foot = 0.0;
        self.out.close(&mut self.open);
    }

    pub fn end(mut self) -> Costs {
        self.close();
        let (mut out, mut curves) = (self.out, self.curves);
        for c in &mut curves {
            for k in 1..STEPS {
                c[k] = [c[k][0] + c[k - 1][0], c[k][1] + c[k - 1][1]];
            }
        }
        out.curves = Curves::of(&curves);
        for (g, (&[clusters, triangles], &model)) in out.groups.iter_mut().zip(self.found.iter().zip(&self.models)) {
            g.model = u8::from(model > 0);
            if let Some(fill) = triangles.checked_div(clusters) {
                g.fill = fill as u8;
            }
        }
        out.mark();
        out
    }
}

impl Costs {
    /// Reads them from a file. Allocates; the game does this work in the loading worker.
    pub fn read(file: &[u8]) -> Result<Self, String> {
        let mut words = vec![0u32; file.len().div_ceil(4)];
        bytemuck::cast_slice_mut::<u32, u8>(&mut words)[..file.len()].copy_from_slice(file);
        let shard = Shard::parse(&bytemuck::cast_slice::<u32, u8>(&words)[..file.len()]).map_err(|e| format!("{e:?}"))?;
        Self::of(&shard)
    }

    /// The same for a file that is open already. Unpacks one segment at a time: a whole zone's
    /// pages are hundreds of megabytes, and a page's memory never shrinks again.
    pub fn of(shard: &Shard<'_>) -> Result<Self, String> {
        let mut making = Making::new(shard);
        each_segment(shard, |s, raw| making.add(shard, s, raw))?;
        Ok(making.end())
    }

    fn close(&mut self, open: &mut (u32, Vec<Gathered>)) {
        if let Some(g) = self.groups.get_mut(open.0 as usize) {
            (g.first_clump, g.clumps) = (self.clumps.len() as u32, open.1.len().min(65_535) as u16);
        }
        for g in open.1.drain(..) {
            let middle: V3 = std::array::from_fn(|k| 0.5 * (g.low[k] + g.high[k]));
            let n = g.balls.len() as f32;
            let radius = g.balls.iter().map(|b| len(std::array::from_fn(|k| b.0[k] - middle[k])) + b.1).fold(0.0, f32::max);
            self.clumps.push(Clump {
                at: middle,
                radius,
                count: n,
                curve: g.like.model,
                big: g.big / n,
                thin_from: f32::from_bits(g.like.thins[0]),
                gone_at: f32::from_bits(g.like.thins[1]),
                rides: g.like.rides,
            });
        }
    }

    /// Is it a part of a model that is drawn in copies?
    #[inline]
    pub fn is_model(&self, group: u32) -> bool {
        self.groups.get(group as usize).is_some_and(|g| g.model != 0)
    }

    /// As words, to pass on from a worker. [`Costs::from_words`] reads them.
    pub fn to_words(&self) -> Vec<u32> {
        let mut out = vec![self.groups.len() as u32, self.clumps.len() as u32, self.curves.len() as u32, self.curves.rises.len() as u32];
        out.extend_from_slice(bytemuck::cast_slice(&self.groups));
        out.extend_from_slice(bytemuck::cast_slice(&self.clumps));
        out.extend_from_slice(&self.curves.first);
        out.extend_from_slice(bytemuck::cast_slice(&self.curves.rises));
        out
    }

    pub fn from_words(words: &[u32]) -> Option<Self> {
        let [groups, clumps, curves, rises, rest @ ..] = words else { return None };
        let (a, rest) = rest.split_at_checked(*groups as usize * size_of::<GroupCost>() / 4)?;
        let (b, rest) = rest.split_at_checked(*clumps as usize * size_of::<Clump>() / 4)?;
        let (c, rest) = rest.split_at_checked(*curves as usize)?;
        let (d, rest) = rest.split_at_checked(*rises as usize * size_of::<Rise>() / 4)?;
        let curves = Curves { first: c.to_vec(), rises: bytemuck::cast_slice(d).to_vec() };
        let out = Self { groups: bytemuck::cast_slice(a).to_vec(), clumps: bytemuck::cast_slice(b).to_vec(), curves, full: Vec::new() };
        rest.is_empty().then_some(out).filter(Self::holds).map(|mut c| {
            c.mark();
            c
        })
    }

    /// As `from_words`, list by list from wherever the words lie, so that nothing stands in memory twice: `fill` hands over the
    /// next bytes, and there are `bytes` of them.
    pub fn from_source(bytes: usize, mut fill: impl FnMut(&mut [u8])) -> Option<Self> {
        fn take<T: bytemuck::Pod>(many: u32, fill: &mut dyn FnMut(&mut [u8])) -> Vec<T> {
            let mut list = vec![T::zeroed(); many as usize];
            fill(bytemuck::cast_slice_mut(&mut list));
            list
        }
        if bytes < 16 {
            return None;
        }
        let mut head = [0u32; 4];
        fill(bytemuck::cast_slice_mut(&mut head));
        let sizes = [size_of::<GroupCost>(), size_of::<Clump>(), 4, size_of::<Rise>()];
        let all = head.iter().zip(sizes).map(|(&n, size)| n as usize * size).try_fold(size_of_val(&head), usize::checked_add)?;
        if all != bytes {
            return None;
        }
        let [groups, clumps, curves, rises] = head;
        let (groups, clumps) = (take(groups, &mut fill), take(clumps, &mut fill));
        let curves = Curves { first: take(curves, &mut fill), rises: take(rises, &mut fill) };
        let mut out = Some(Self { groups, clumps, curves, full: Vec::new() }).filter(Self::holds)?;
        out.mark();
        Some(out)
    }

    /// The bytes that `to_words` would take.
    pub fn bytes(&self) -> usize {
        16 + size_of_val(&self.groups[..]) + size_of_val(&self.clumps[..]) + size_of_val(&self.curves.first[..]) + size_of_val(&self.curves.rises[..])
    }

    /// The groups and clumps in those words, without a copy. None unless each group's clumps and each clump's curve are there.
    pub fn listed(words: &[u32]) -> Option<Listed<'_>> {
        let [groups, clumps, curves, _rises, rest @ ..] = words else { return None };
        let (a, rest) = rest.split_at_checked(*groups as usize * size_of::<GroupCost>() / 4)?;
        let (b, _) = rest.split_at_checked(*clumps as usize * size_of::<Clump>() / 4)?;
        let (groups, clumps): (&[GroupCost], &[Clump]) = (bytemuck::cast_slice(a), bytemuck::cast_slice(b));
        let good = groups.iter().all(|g| g.first_clump as usize + usize::from(g.clumps) <= clumps.len()) && clumps.iter().all(|c| c.curve < *curves);
        good.then_some(Listed { groups, clumps })
    }

    /// Does everything point at something that is there?
    fn holds(&self) -> bool {
        self.groups.iter().all(|g| g.first_clump as usize + usize::from(g.clumps) <= self.clumps.len())
            && self.clumps.iter().all(|c| (c.curve as usize) < self.curves.len())
            && self.curves.holds()
    }
}

#[derive(Clone, Copy, PartialEq)]
struct Like {
    model: u32,
    patch: [i32; 2],
    octave: i32,
    thins: [u32; 2],
    rides: u32,
}

struct Gathered {
    like: Like,
    low: V3,
    high: V3,
    big: f32,
    balls: Vec<(V3, f32)>,
}

fn gather(all: &mut Vec<Gathered>, like: Like, at: V3, radius: f32, big: f32) {
    let like = Like { patch: [at[0], at[2]].map(|m| (m / PATCH).floor() as i32), ..like };
    let k = all.iter().position(|g| g.like == like).unwrap_or_else(|| {
        all.push(Gathered { like, low: at, high: at, big: 0.0, balls: Vec::new() });
        all.len() - 1
    });
    let g = &mut all[k];
    g.low = std::array::from_fn(|k| g.low[k].min(at[k]));
    g.high = std::array::from_fn(|k| g.high[k].max(at[k]));
    g.big += big;
    g.balls.push((at, radius));
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Whoever stands inside a wide clump needs every detail of its model, however far off each copy is.
    #[test]
    fn copies_far_apart_are_no_clump() {
        let like = Like { model: 1, patch: [0; 2], octave: 0, thins: [0; 2], rides: 0 };
        let mut all = Vec::new();
        for at in [[-200.0, 0.0, 10.0], [200.0, 0.0, 10.0], [205.0, 0.0, 12.0]] {
            gather(&mut all, like, at, 3.0, 0.0);
        }
        let mut c = Costs { groups: vec![GroupCost::default()], ..Costs::default() };
        c.close(&mut (0, all));
        assert_eq!(c.clumps.iter().map(|c| c.count).collect::<Vec<_>>(), [1.0, 2.0]);
        assert!(c.clumps.iter().all(|c| c.radius < PATCH), "{:?}", c.clumps);
    }

    #[test]
    fn words_there_and_back() {
        let mut c = Costs {
            groups: vec![GroupCost { first_clump: 0, clumps: 1, model: 0, fill: 90 }, GroupCost { model: 1, ..GroupCost::default() }],
            clumps: vec![Clump { count: 4.0, curve: 0, ..Clump::default() }],
            curves: Curves::of(&[[[1.0, 2.0]; STEPS]]),
            ..Costs::default()
        };
        assert_eq!(Costs::from_words(&c.to_words()).as_ref(), Some(&c));
        assert!(!c.is_model(0) && c.is_model(1) && !c.is_model(9));
        let words = c.to_words();
        assert_eq!(Costs::from_words(&words[..words.len() - 1]), None);
        c.clumps[0].curve = 7;
        assert_eq!(Costs::from_words(&c.to_words()), None, "a curve that isn't there");
    }

    #[test]
    fn copies_thin_out_and_curves_read_between_steps() {
        let c = Clump { radius: 10.0, count: 9.0, thin_from: 100.0, gone_at: 200.0, ..Clump::default() };
        assert_eq!((c.stand(50.0), c.stand(200.0)), (1.0, 0.0));
        assert!((c.stand(150.0) - 0.55).abs() < 1e-6);
        assert_eq!(Clump::default().stand(1.0e6), 1.0);
        // From within, none is at no distance at all; from far off all are about as far as the middle.
        assert!(c.spread(0.0)[0] > 4.0 && c.spread(0.0)[2] < 10.0);
        assert_eq!(c.spread(1000.0), [994.0, 1000.0, 1006.0]);
        let mut curve = [[0.0; 2]; STEPS];
        (curve[4], curve[5]) = ([10.0, 100.0], [20.0, 300.0]);
        let packed = Curves::of(&[curve]);
        assert_eq!(cost(packed.get(0), FIRST + 2.25), [15.0, 200.0]);
        assert_eq!(cost(packed.get(0), 99.0), curve[STEPS - 1]);
    }

    /// The same to the bit as from the whole curve, at every error, and equal ones are there once.
    #[test]
    fn packed_curves_say_what_the_whole_ones_say() {
        let whole = |c: &Curve, log_error: f32| -> [f32; 2] {
            let x = ((log_error - FIRST) * PER_DOUBLING).clamp(0.0, (STEPS - 1) as f32);
            let k = (x as usize).min(STEPS - 2);
            std::array::from_fn(|i| c[k][i] + (c[k + 1][i] - c[k][i]) * (x - k as f32))
        };
        let mut all = vec![[[0.0; 2]; STEPS], [[3.0, 300.0]; STEPS]];
        for (n, steps) in [vec![1], vec![0, 39], vec![5, 6, 7, 30], vec![38], (0..STEPS).collect()].into_iter().enumerate() {
            let mut c = [[7.0, 700.0]; STEPS];
            for k in steps {
                c[k..].iter_mut().for_each(|v| *v = [v[0] * 0.7, v[1] * 0.6 + n as f32]);
            }
            all.extend([c, c]);
        }
        let packed = Curves::of(&all);
        assert!(packed.holds() && packed.len() == all.len());
        assert!((2..all.len()).step_by(2).all(|m| packed.first[m] == packed.first[m + 1]));
        for (m, c) in all.iter().enumerate() {
            for i in -20..700 {
                let e = FIRST + i as f32 / 31.0;
                assert_eq!(cost(packed.get(m as u32), e).map(f32::to_bits), whole(c, e).map(f32::to_bits), "model {m} at {e}");
            }
        }
        let mut broken = packed.clone();
        broken.rises.last_mut().unwrap().last = 0;
        assert!(!broken.holds(), "a curve without an end");
        assert!(!Curves { first: vec![packed.rises.len() as u32], ..packed.clone() }.holds());
    }
}
