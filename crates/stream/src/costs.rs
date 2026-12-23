//! What a zone's shapes cost to draw, for the sweep in `steer.rs`.
//!
//! The land is known group by group. A model isn't: its groups load once, but the graphics card
//! cuts it anew for every copy, by that copy's own distance. So each model gets a curve, what one
//! copy costs at every error allowed, and the copies in a batch are gathered into clumps, one for
//! each model and size.

use crate::meta::{LEAVES_PX, PX_AT_1M};
use crate::pos::{V3, len};
use crate::real::half_to_f32;
use format::lod::K_OVER_LIMIT;
use format::codec::Decoder;
use format::{NEVER, NONE, PAGE_SIZE, Page, Shard, page_kind};

/// Steps of a curve, two to each doubling of the error allowed, from 2^-14 m.
pub const STEPS: usize = 40;
const PER_DOUBLING: f32 = 2.0;
const FIRST: f32 = -14.0;

/// Clusters and triangles of one copy at each step.
pub type Curve = [[f32; 2]; STEPS];

#[derive(Clone, Copy, Debug, Default, PartialEq, bytemuck::Pod, bytemuck::Zeroable)]
#[repr(C)]
pub struct GroupCost {
    pub first_clump: u32,
    pub clumps: u16,
    /// 1 for a part of a model that is drawn in copies.
    pub model: u8,
    /// Triangles in a cluster, on average.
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
    /// See [`often`].
    pub often: f32,
}

/// How many times smaller than 1,964 rows a picture may be until a copy so many metres across, gone at that distance,
/// leaves with [`LEAVES_PX`] pixels. At least 1.
pub fn often(tall: f32, gone_at: f32) -> f32 {
    (tall * PX_AT_1M / (LEAVES_PX * gone_at.max(1.0e-3))).max(1.0)
}

/// What copies that leave for good make of the metres in their file: `px` is [`crate::Leaving::px`] over
/// [`PX_AT_1M`]. The same line as in `cut_copies.wgsl`.
#[inline]
pub fn nearer(often: f32, [px, far_share]: [f32; 2]) -> f32 {
    px.min(1.0).max((px * often).min(1.0) * far_share)
}

/// On how much of the way from `thin_from` to `gone_at` one copy leaves: 1 over this. `radius` in metres.
#[inline]
pub fn steep(thin_from: f32, gone_at: f32, radius: f32) -> f32 {
    ((gone_at - thin_from) * (gone_at + thin_from) / (450.0 * radius.max(1.0e-3))).clamp(1.0, 11.0)
}

/// How much of a copy stands, as `cut_copies.wgsl` has it. `far`: metres to its foot, `leaves`: from where to where
/// its kind leaves, `rank`: its place in that order, `batch`: the weight of its batch, `now`: see [`nearer`].
pub fn grow(far: f32, leaves: [f32; 2], rank: f32, batch: f32, radius: f32, now: [f32; 2]) -> f32 {
    let [thin_from, gone_at] = leaves.map(|m| m * nearer(often(2.0 * radius, leaves[1]), now));
    let share = (gone_at - far) / (gone_at - thin_from).max(1.0e-3);
    let steep = steep(thin_from, gone_at, radius);
    (share * steep - rank * (steep - 1.0)).clamp(0.0, 1.0).min(batch)
}

/// The costs of one zone file. Empty if nobody said: then every model counts as one copy.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Costs {
    pub groups: Vec<GroupCost>,
    pub clumps: Vec<Clump>,
    pub curves: Vec<Curve>,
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
pub fn cost(curve: &Curve, log_error: f32) -> [f32; 2] {
    let x = ((log_error - FIRST) * PER_DOUBLING).clamp(0.0, (STEPS - 1) as f32);
    let k = (x as usize).min(STEPS - 2);
    let part = x - k as f32;
    std::array::from_fn(|i| curve[k][i] + (curve[k + 1][i] - curve[k][i]) * part)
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
        let bad = |e: format::Error| format!("{e:?}");
        let t = &shard.tables;
        let errors: Vec<f32> = t.groups.iter().map(|g| if g.error >= NEVER { f32::MAX } else { g.error + g.sphere[3] / K_OVER_LIMIT }).collect();
        let models: Vec<usize> = t.groups.iter().map(|g| usize::from(g.model)).collect();
        let balls: Vec<[f32; 4]> = t.models.iter().map(|m| m.sphere).collect();
        // What starts and ends to be drawn at each step.
        let mut curves = vec![[[0.0f32; 2]; STEPS]; balls.len()];
        let mut found = vec![[0u32; 2]; errors.len()];
        let on = stands(shard);
        let mut out = Self { groups: vec![GroupCost::default(); errors.len()], ..Self::default() };
        let (mut decoder, mut words) = (Decoder::new(), Vec::<u32>::new());
        let mut entries = t.pages.iter();
        // The batch, and in it every clump begun.
        let mut open: (u32, Vec<Gathered>) = (NONE, Vec::new());
        for s in t.segments.iter() {
            words.clear();
            words.resize(s.raw as usize / 4, 0);
            decoder.decode(s, shard.segment_bytes(s).map_err(bad)?, bytemuck::cast_slice_mut(&mut words)).map_err(bad)?;
            for (page, e) in bytemuck::cast_slice::<u32, u8>(&words).as_chunks::<PAGE_SIZE>().0.iter().zip(entries.by_ref()) {
                if e.kind == page_kind::GEOMETRY {
                    for c in Page::parse(page).map_err(bad)?.clusters {
                        let g = c.group as usize;
                        let triangles = u32::from(c.triangle_count);
                        found[g] = [found[g][0] + 1, found[g][1] + triangles];
                        let ends = step(errors[g]).ceil() as usize;
                        let starts = if c.source == NONE { 0 } else { (step(errors[c.source as usize]).ceil() as usize).min(ends) };
                        for (k, by) in [(starts, 1.0), (ends, -1.0)] {
                            if let Some(s) = curves[models[g]].get_mut(k) {
                                *s = [s[0] + by, s[1] + by * triangles as f32];
                            }
                        }
                    }
                } else if e.kind == page_kind::INSTANCES {
                    if open.0 != e.first_group {
                        out.close(&mut open);
                        open.0 = e.first_group;
                    }
                    let carrier = usize::try_from(Page::header(page).map_err(bad)?.mover).ok().and_then(|m| on.get(m)).copied().unwrap_or(STILL);
                    let (runs, placed) = Page::parse_instances(page).map_err(bad)?;
                    for r in runs {
                        let ball = balls.get(usize::from(r.model)).ok_or("copies of a model that isn't there")?;
                        for i in &placed[usize::from(r.first)..][..usize::from(r.count)] {
                            let [x, y, z] = i.rot.map(|v| f32::from(v) / 32_767.0);
                            let w = (1.0 - x * x - y * y - z * z).max(0.0).sqrt();
                            let size = i.scale.map(half_to_f32);
                            let rows = chain(&carrier, &turned([x, y, z, w], size, i.pos));
                            let big = size.into_iter().fold(0.0, f32::max).max(1.0e-3);
                            let like = Like { model: u32::from(r.model), octave: (big.log2() * 2.0).round() as i32, thins: [r.thin_from.to_bits(), r.gone_at.to_bits()] };
                            let at = carry(&rows, [ball[0], ball[1], ball[2]]);
                            gather(&mut open.1, like, at, ball[3] * big, big.log2());
                        }
                    }
                }
            }
        }
        out.close(&mut open);
        for c in &mut curves {
            for k in 1..STEPS {
                c[k] = [c[k][0] + c[k - 1][0], c[k][1] + c[k - 1][1]];
            }
        }
        out.curves = curves;
        for (g, (&[clusters, triangles], &model)) in out.groups.iter_mut().zip(found.iter().zip(&models)) {
            g.model = u8::from(model > 0);
            g.fill = triangles.checked_div(clusters).unwrap_or(0) as u8;
        }
        Ok(out)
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
                often: often(2.0 * g.balls.iter().map(|b| b.1).fold(0.0, f32::max), f32::from_bits(g.like.thins[1])),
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
        let mut out = vec![self.groups.len() as u32, self.clumps.len() as u32, self.curves.len() as u32];
        out.extend_from_slice(bytemuck::cast_slice(&self.groups));
        out.extend_from_slice(bytemuck::cast_slice(&self.clumps));
        out.extend_from_slice(bytemuck::cast_slice(&self.curves));
        out
    }

    pub fn from_words(words: &[u32]) -> Option<Self> {
        let [groups, clumps, curves, rest @ ..] = words else { return None };
        let (a, rest) = rest.split_at_checked(*groups as usize * size_of::<GroupCost>() / 4)?;
        let (b, rest) = rest.split_at_checked(*clumps as usize * size_of::<Clump>() / 4)?;
        let (c, rest) = rest.split_at_checked(*curves as usize * size_of::<Curve>() / 4)?;
        let out = Self { groups: bytemuck::cast_slice(a).to_vec(), clumps: bytemuck::cast_slice(b).to_vec(), curves: bytemuck::cast_slice(c).to_vec() };
        rest.is_empty().then_some(out).filter(Self::holds)
    }

    /// Does everything point at something that is there?
    fn holds(&self) -> bool {
        self.groups.iter().all(|g| g.first_clump as usize + usize::from(g.clumps) <= self.clumps.len())
            && self.clumps.iter().all(|c| (c.curve as usize) < self.curves.len())
    }
}

#[derive(Clone, Copy, PartialEq)]
struct Like {
    model: u32,
    octave: i32,
    thins: [u32; 2],
}

struct Gathered {
    like: Like,
    low: V3,
    high: V3,
    big: f32,
    balls: Vec<(V3, f32)>,
}

fn gather(all: &mut Vec<Gathered>, like: Like, at: V3, radius: f32, big: f32) {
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

    #[test]
    fn words_there_and_back() {
        let mut c = Costs {
            groups: vec![GroupCost { first_clump: 0, clumps: 1, model: 0, fill: 90 }, GroupCost { model: 1, ..GroupCost::default() }],
            clumps: vec![Clump { count: 4.0, curve: 0, ..Clump::default() }],
            curves: vec![[[1.0, 2.0]; STEPS]],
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
        assert_eq!(cost(&curve, FIRST + 2.25), [15.0, 200.0]);
        assert_eq!(cost(&curve, 99.0), curve[STEPS - 1]);
    }
}
