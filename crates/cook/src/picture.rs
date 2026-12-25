//! Texture tiles for `packing::PICTURE`: as small as they can be with an error that is good enough.

use std::borrow::Cow;

use format::coder::picture::{
    Learnt, Near, Opener, Picture, SIDE, SIZES, Source, Squares, blocks, step, texels,
};
use format::coder::write::Written;
use format::coder::{CONTEXTS, OF_PICTURES, SETS, TOKENS, Tables, first};
use rayon::prelude::*;

const AREA: usize = SIDE * SIDE;
pub type Axes = [[f32; 4]; 4];
/// Where a tile comes from.
pub struct Texels {
    pub source: Vec<[u8; 4]>,
    /// Which of them belong to a picture. Transparent black does; what a tile has too much doesn't. Only the
    /// cook's own layout can tell the two apart.
    pub used: Vec<bool>,
    /// The fourth channel may be how opaque a texel is, so 255 in it is as much an edge as 0. It may as well be
    /// something else: Cratefall's ground has the grass in it. So the colour under it always counts.
    pub opacity: bool,
    /// Numbers in one channel: the tile holds them as they are.
    pub exact: bool,
    /// It lies over wide land once: see [`FLAT`].
    pub land: bool,
}

/// A tile's texels, and how much each of them matters.
pub struct Tile {
    pub source: Vec<[u8; 4]>,
    /// 0 for what never shows.
    pub weights: Vec<f32>,
    pub used: Vec<bool>,
    /// Whether the fourth channel says anything.
    pub alpha: bool,
    /// Whether 255 in it is an edge. 0 always is.
    pub opacity: bool,
    /// Whether its squares have to keep their mean colour: see [`FLAT`].
    pub land: bool,
    /// The source, with what never shows filled in smoothly.
    pub filled: Vec<[f32; 4]>,
}

impl Tile {
    pub fn new(from: &Texels) -> Self {
        let Texels { source, used, opacity, land, .. } = from;
        let alpha = source.iter().zip(used).any(|(p, u)| *u && p[3] != 255);
        let weights = used.iter().map(|u| *u as u8 as f32).collect();
        let mut t = Self {
            source: source.clone(),
            weights,
            used: used.clone(),
            opacity: *opacity,
            land: *land,
            alpha,
            filled: source.iter().map(|p| p.map(f32::from)).collect(),
        };
        t.fill();
        t
    }

    /// Hidden texels take the mean of the smallest square around them that shows, and are smoothed.
    fn fill(&mut self) {
        let hidden: Vec<usize> = (0..AREA).filter(|i| self.weights[*i] < 0.02).collect();
        if hidden.is_empty() {
            return;
        }
        if hidden.len() == AREA {
            // Nothing shows at all: no colour, and opacity as it is.
            for (p, used) in self.filled.iter_mut().zip(&self.used) {
                *p = [128.0, 128.0, 128.0, if *used { p[3] } else { 0.0 }];
            }
            return;
        }
        let mut squares: Vec<Vec<[f32; 5]>> = vec![
            (0..AREA)
                .map(|i| {
                    let [r, g, b, a] = self.filled[i];
                    if self.weights[i] < 0.02 {
                        [0.0; 5]
                    } else {
                        [r, g, b, a, 1.0]
                    }
                })
                .collect(),
        ];
        let mut n = SIDE;
        while n > 1 {
            let fine = &squares[squares.len() - 1];
            let half = n / 2;
            let coarse = (0..half * half).map(|i| {
                let at = i / half * 2 * n + i % half * 2;
                let sum: [f32; 5] = std::array::from_fn(|k| {
                    [at, at + 1, at + n, at + n + 1]
                        .iter()
                        .map(|j| fine[*j][k])
                        .sum()
                });
                sum.map(|v| v / sum[4].max(1.0))
            });
            let coarse = coarse.collect();
            squares.push(coarse);
            n = half;
        }
        for &i in &hidden {
            // Past the edge of what is used, the fourth channel is free too.
            let free = !self.used[i];
            let around = squares
                .iter()
                .enumerate()
                .map(|(l, s)| s[((i / SIDE) >> l) * (SIDE >> l) + ((i % SIDE) >> l)]);
            if let Some(s) = around.into_iter().find(|s| s[4] > 0.0) {
                for k in 0..if free { 4 } else { 3 } {
                    self.filled[i][k] = s[k] / s[4];
                }
            }
            if free && !self.alpha {
                self.filled[i][3] = 255.0;
            }
        }
        for _ in 0..30 {
            for &i in &hidden {
                let (x, y) = (i % SIDE, i / SIDE);
                let near = [
                    (x > 0).then(|| i - 1),
                    (x + 1 < SIDE).then(|| i + 1),
                    (y > 0).then(|| i - SIDE),
                    (y + 1 < SIDE).then(|| i + SIDE),
                ];
                let n = near.iter().flatten().count() as f32;
                let mean: [f32; 3] = std::array::from_fn(|k| {
                    near.iter()
                        .flatten()
                        .map(|j| self.filled[*j][k])
                        .sum::<f32>()
                        / n
                });
                self.filled[i][..3].copy_from_slice(&mean);
            }
        }
    }

    /// Finished blocks against the source. First the mean square error, colours by weight, opacity everywhere; then
    /// the fourth channel by itself, whatever the colours do: every texel that belongs to a picture counts.
    pub fn compare(&self, blocks: &[u8]) -> (f32, Opacity) {
        let (mut sum, mut shown) = (0f64, 0f64);
        let (mut edge, mut most, mut colour, mut off, mut count) = (0, 0, 0, 0u32, 0u32);
        let mut turned = 0;
        let mut cells = vec![[0f32; 4]; AREA / 64];
        for (b, block) in blocks.as_chunks::<16>().0.iter().enumerate() {
            astc_decode::astc_decode_block(block, astc_decode::Footprint::new(4, 4), |x, y, c| {
                let i = (b / 32 * 4 + y as usize) * SIDE + b % 32 * 4 + x as usize;
                let from = self.source[i];
                let d = |k: usize| (c[k] as f64 - from[k] as f64).powi(2);
                let w = self.weights[i] as f64;
                sum += w * (d(0) + d(1) + d(2));
                shown += (w > 0.0) as u8 as f64;
                if self.used[i] {
                    let cell = &mut cells[i / SIDE / 8 * (SIDE / 8) + i % SIDE / 8];
                    (0..3).for_each(|k| cell[k] += c[k] as f32 - from[k] as f32);
                    cell[3] += 1.0;
                    if self.alpha {
                        sum += d(3);
                    }
                    let by = c[3].abs_diff(from[3]);
                    if from[3] == 0 || from[3] == 255 {
                        edge = by.max(edge);
                        turned += (by > 127) as u32;
                    }
                    colour = (0..3).map(|k| c[k].abs_diff(from[k])).fold(colour, u8::max);
                    most = by.max(most);
                    off += by as u32;
                    count += 1;
                }
            });
        }
        let error = sum / shown.max(1.0) / if self.alpha { 4.0 } else { 3.0 };
        let mut offs: Vec<f32> = cells.iter().filter(|c| c[3] > 32.0).map(|c| (0..3).map(|k| (c[k] / c[3]).abs()).fold(0.0, f32::max)).collect();
        offs.sort_by(f32::total_cmp);
        let flat = offs.get(offs.len() * 98 / 100).copied().unwrap_or(0.0);
        let square = offs.last().copied().unwrap_or(0.0);
        (error as f32, Opacity { edge, mean: off as f32 / count.max(1) as f32, most, colour, turned, flat, square })
    }
    pub fn error(&self, blocks: &[u8]) -> f32 {
        self.compare(blocks).0
    }
    pub fn opacity(&self, blocks: &[u8]) -> Opacity {
        self.compare(blocks).1
    }
    /// Are there edges in the fourth channel?
    pub fn edges(&self) -> bool {
        let edge = |v: u8| v == 0 || v == 255 && self.opacity;
        self.alpha && self.source.iter().zip(&self.used).any(|(p, u)| *u && edge(p[3]))
    }

    /// How neighbours differ, channel against channel: what squares of cosines have to hold.
    pub fn spread(&self) -> [[f64; 4]; 4] {
        let mut s = [[0f64; 4]; 4];
        for i in (0..AREA - SIDE).filter(|i| i % SIDE < SIDE - 1) {
            let f = &self.filled;
            let d: [f64; 4] =
                std::array::from_fn(|k| (f[i][k] * 2.0 - f[i + 1][k] - f[i + SIDE][k]) as f64);
            for a in 0..4 {
                for b in 0..4 {
                    s[a][b] += d[a] * d[b] / AREA as f64;
                }
            }
        }
        s
    }
    /// The set of axes on which a tile is smallest.
    pub fn axes(&self, learnt: &Learnt) -> u8 {
        let s = self.spread();
        let bits = |a: &Axes| -> f64 {
            let on = |r: &[f32; 4]| {
                (0..4)
                    .map(|i| {
                        (0..4)
                            .map(|j| r[i] as f64 * s[i][j] * r[j] as f64)
                            .sum::<f64>()
                    })
                    .sum::<f64>()
            };
            a[..3 + self.alpha as usize]
                .iter()
                .map(|r| (on(r) / 4.0).max(1.0).log2())
                .sum()
        };
        let of = &learnt.axes[self.alpha as usize * 16..][..16];
        (0..16)
            .min_by(|a, b| bits(&of[*a]).total_cmp(&bits(&of[*b])))
            .unwrap_or(0) as u8
    }
    /// The cosines on these axes, not rounded.
    pub fn cosines(&self, axes: &Axes, size: usize) -> Vec<f32> {
        let q = Squares::of(size as u8).expect("one of three");
        let (n, m) = (q.side, SIDE / q.side);
        let mut out = vec![0f32; (3 + self.alpha as usize) * AREA];
        for (plane, axis) in out.chunks_mut(AREA).zip(axes) {
            for (i, square) in plane.chunks_mut(n * n).enumerate() {
                for (k, to) in square.iter_mut().enumerate() {
                    let p = self.filled[(i / m * n + k / n) * SIDE + i % m * n + k % n];
                    *to = (0..3 + self.alpha as usize)
                        .map(|c| axis[c] * (p[c] - 128.0))
                        .sum();
                }
                q.forward(square);
            }
        }
        out
    }
}

/// How far single texels are off, of 255: first of all the fourth channel.
#[derive(Clone, Copy, Debug, Default)]
pub struct Opacity {
    /// At most, where the source is 0 or 255: something that nobody sees, or that nothing shows through.
    pub edge: u8,
    /// On average.
    pub mean: f32,
    /// At most, anywhere.
    pub most: u8,
    /// And the other channels at most, anywhere.
    pub colour: u8,
    /// How many clear texels are more solid than clear now, or the other way round.
    pub turned: u32,
    /// How far the mean colour of a square of 8 texels is off, for all but the worst 2 % of them.
    pub flat: f32,
    /// The same for the worst of them.
    pub square: f32,
}
/// More than this and an edge isn't one any more. Where the channel isn't opacity but, say, roughness, blocks
/// that were further off before may stay so.
const EDGE: u8 = 4;
/// So much more than before may opacity be off on average.
const MEAN: f32 = 1.0;
/// This far off may any texel be, or a little further than before.
const MOST: u8 = 24;
/// The same for the colour of a texel, and how much further than before.
const COLOUR: [u8; 2] = [48, 16];

/// So far may the mean colour of a square of 8 texels be off in a picture that lies over wide land once, in 255ths, or a
/// tenth more than in the cooked blocks. Such a picture is seen much enlarged and is smooth over many metres, so squares
/// that are off by 3 or 4 show as a checkerboard, while the mean error of the tile says that all is well.
const FLAT: f32 = 1.0;
/// The same for the worst 2 % of a tile's squares: [`FLAT`] is for the others.
const SQUARE: f32 = 2.5;

/// No tile with loss is further than this from its source, in dB, and none that was further before gets one. The
/// cooked blocks hold some reliefs no better than 23 dB, and what is wrong with them is a pattern that shows from
/// 1.5 m: even a truer tile looks different there.
const LEAST: f32 = 28.0;

/// What a tile must keep to.
#[derive(Clone, Copy, Debug)]
pub struct Limit {
    error: f32,
    opacity: f32,
    edge: u8,
    most: u8,
    colour: u8,
    turned: u32,
    flat: f32,
    square: f32,
}
impl Limit {
    /// `today`: the tile's blocks as they were cooked. At most `worse` dB more than theirs, or at `enough` dB, but
    /// never under [`LEAST`]. Where theirs are under it, nothing but themselves will do.
    pub fn new(t: &Tile, today: &[u8], worse: f32, enough: f32) -> Self {
        let (error, o) = t.compare(today);
        let at = |db: f32| 65025.0 / 10f32.powf(db / 10.0);
        let error = if error > at(LEAST) { 0.0 } else { (error * 10f32.powf(worse / 10.0)).max(at(enough)).min(at(LEAST)) };
        let edge = if t.opacity || !t.alpha { EDGE } else { o.edge.max(EDGE) };
        let only = |v: f32| if t.land { v } else { f32::MAX };
        let (most, colour) = (o.most.saturating_add(8).max(MOST), o.colour.saturating_add(COLOUR[1]).max(COLOUR[0]));
        Self { error, opacity: o.mean + MEAN, edge, most, colour, turned: o.turned, flat: only(FLAT.max(o.flat * 1.1)), square: only(SQUARE.max(o.square * 1.1)) }
    }
    /// The cook's own: nobody sees the difference.
    pub fn ours(t: &Tile, today: &[u8]) -> Self {
        Self::new(t, today, 1.0, 42.0)
    }
    /// Is this good enough? If not, what it breaks.
    pub fn check(&self, t: &Tile, blocks: &[u8]) -> Result<Opacity, String> {
        let (error, o) = t.compare(blocks);
        self.holds(error, &o).map(|()| o)
    }
    fn holds(&self, error: f32, o: &Opacity) -> Result<(), String> {
        if o.edge > self.edge {
            return Err(format!("opacity off by {} of 255 where it is none or all, {} allowed", o.edge, self.edge));
        }
        if o.turned > self.turned {
            return Err(format!("{} texels turned from clear to solid or back, {} allowed", o.turned, self.turned));
        }
        if o.most > self.most {
            return Err(format!("opacity off by {} of 255, {} allowed", o.most, self.most));
        }
        if o.mean > self.opacity {
            return Err(format!("opacity off by {} on average, {} allowed", o.mean, self.opacity));
        }
        if o.colour > self.colour {
            return Err(format!("a texel's colour off by {} of 255, {} allowed", o.colour, self.colour));
        }
        if o.flat > self.flat {
            return Err(format!("the mean colour of its squares is off by {} of 255, {} allowed", o.flat, self.flat));
        }
        if o.square > self.square {
            return Err(format!("the mean colour of one square is off by {} of 255, {} allowed", o.square, self.square));
        }
        if error > self.error {
            return Err(format!("mean square error {error}, {} allowed", self.error));
        }
        Ok(())
    }
}

/// Bits of each token in each context.
pub struct Costs(Vec<f32>);
impl Costs {
    /// With these sets, or the mean of all.
    pub fn new(t: &Tables, sets: Option<&[u8]>) -> Self {
        let mut all = vec![0f32; CONTEXTS * TOKENS];
        for f in OF_PICTURES {
            for c in first(f)..first(f + 1) {
                for v in 0..TOKENS {
                    all[c * TOKENS + v] = match sets {
                        Some(s) => t.cost(s[f - OF_PICTURES.start], c, v),
                        None => (0..SETS as u8).map(|s| t.cost(s, c, v)).sum::<f32>() / SETS as f32,
                    };
                }
            }
        }
        Self(all)
    }
    /// Of a number as `Coder::number` writes it.
    #[inline(always)]
    fn number(&self, context: usize, v: u32) -> f32 {
        if v < 16 {
            return self.0[context * TOKENS + v as usize];
        }
        let e = 31 - v.leading_zeros();
        self.0[context * TOKENS + (16 + (e - 4) * 2 + (v >> (e - 1) & 1)) as usize] + (e - 1) as f32
    }
}

/// Rounds each cosine to what costs least, bits and error together.
pub struct Rounder<'a> {
    pub cosines: &'a [f32],
    pub head: Picture,
    pub costs: &'a Costs,
    /// What a bit may cost in squared steps.
    pub price: f32,
    square: [i16; 256],
}
impl<'a> Rounder<'a> {
    pub fn new(cosines: &'a [f32], head: Picture, costs: &'a Costs, price: f32) -> Self {
        Self {
            cosines,
            head,
            costs,
            price,
            square: [0; 256],
        }
    }
}
impl Source for Rounder<'_> {
    fn head(&self) -> u32 {
        (&self.head).head()
    }
    fn mean(&mut self, at: usize, _: i32) -> i32 {
        (self.cosines[at * SIZES[self.head.size as usize].pow(2)] / step(self.head.step)).round()
            as i32
    }
    fn square(&mut self, at: usize, near: &Near, large: &mut [u8]) -> (&[i16], usize) {
        let q = near.squares;
        let n = q.side * q.side;
        let by = 1.0 / step(self.head.step);
        let list = &self.cosines[at * n..][..n];
        self.square[..n].fill(0);
        // Everything up to each place, or nothing after it: the cheapest end wins.
        let (mut sum, mut best) = (0f32, (self.price * self.costs.number(near.count, 0), 0));
        for (j, k) in q.scan.iter().enumerate().skip(1) {
            let k = *k as usize;
            let x = list[k].abs() * by;
            let c = near.context(k, near.level(large, k), false);
            let top = (x + 0.5) as u32;
            let mut least = (f32::MAX, 0);
            for v in [0, top.saturating_sub(1), top] {
                let bits = self.costs.number(c, v) + (v > 0) as u8 as f32;
                // Counted from what leaving it out costs.
                let d = x - v as f32;
                let j = d * d - x * x + self.price * bits;
                if j < least.0 {
                    least = (j, v);
                }
            }
            let v = least.1;
            sum += least.0;
            self.square[k] = if list[k] < 0.0 { -(v as i32) } else { v as i32 } as i16;
            large[near.place(k)] = v.min(255) as u8;
            if v > 0 {
                let end = sum + self.price * self.costs.number(near.count, j as u32);
                if end < best.0 {
                    best = (end, j);
                }
            }
        }
        for k in &q.scan[best.1 + 1..] {
            self.square[*k as usize] = 0;
        }
        (&self.square[..n], best.1)
    }
}

pub struct Coded {
    pub pack: Vec<u8>,
    pub blocks: Vec<u8>,
    pub error: f32,
    pub opacity: Opacity,
}

/// What the cook keeps for all tiles.
pub struct Coder<'a> {
    pub tables: &'a Tables,
    pub learnt: &'a Learnt,
    pub maker: &'a format::coder::astc::Maker,
    pub mean: Costs,
}
impl Coder<'_> {
    pub fn round(
        &self,
        t: &Tile,
        cosines: &[f32],
        size: u8,
        axes: u8,
        edges: u8,
        step: u8,
    ) -> (Written, Picture, Vec<u8>) {
        let head = Picture {
            size,
            alpha: t.alpha,
            edges,
            axes,
            step,
            numbers: vec![],
        };
        let price = 0.12;
        let (w, ..) = Written::picture(
            Rounder::new(cosines, head.clone(), &self.mean, price),
            self.learnt,
        )
        .expect("a tile");
        let costs = Costs::new(self.tables, Some(&w.choose(self.tables, OF_PICTURES)));
        Written::picture(Rounder::new(cosines, head, &costs, price), self.learnt).expect("a tile")
    }
    pub fn code(&self, t: &Tile, cosines: &[f32], size: u8, axes: u8, edges: u8, step: u8) -> Option<Coded> {
        let (w, p, levels) = self.round(t, cosines, size, axes, edges, step);
        let mut out = vec![];
        blocks(&texels(&p, &levels, self.learnt), p.edges, self.maker, &mut out);
        let (error, opacity) = t.compare(&out);
        // An error says that it is too long, which no useful tile is.
        let pack = w.pack_picture(self.tables).ok()?;
        Some(Coded {
            pack,
            blocks: out,
            error,
            opacity,
        })
    }
    /// The smallest pack within the limit, if there is one.
    pub fn fit(&self, t: &Tile, limit: &Limit) -> Option<Coded> {
        let axes = t.axes(self.learnt);
        let of = &self.learnt.axes[t.alpha as usize * 16 + axes as usize];
        let all: [Vec<f32>; 3] = std::array::from_fn(|s| t.cosines(of, s));
        let find = |s: usize, edges: u8, from: u8, to: u8| -> Option<(u8, Coded)> {
            let (mut good, mut low, mut high) = (None, from as i32, to as i32);
            while low <= high {
                let i = (low + high) / 2;
                match self.code(t, &all[s], s as u8, axes, edges, i as u8) {
                    Some(c) if limit.holds(c.error, &c.opacity).is_err() => high = i - 1,
                    c => {
                        good = c.map(|c| (i as u8, c)).or(good);
                        low = i + 1;
                    }
                }
            }
            good
        };
        let mut edges = t.edges() as u8;
        let first = find(1, edges, 0, 47);
        let mut at = first.as_ref().map_or(0, |f| f.0);
        let mut best = first.map(|f| f.1);
        // A wider band beside 0 and 255 that is taken for those hides the ripples of larger steps.
        for wider in 2..if edges > 0 { 4 } else { 0 } {
            match find(1, wider, at, (at + 12).min(47)) {
                Some((i, c)) if best.as_ref().is_none_or(|b| c.pack.len() < b.pack.len()) => {
                    (edges, at, best) = (wider, i, Some(c));
                }
                _ => break,
            }
        }
        for s in [0, 2] {
            // The step will be nearly the same.
            if let Some((_, c)) = find(s, edges, at.saturating_sub(3), at + 3)
                && best.as_ref().is_none_or(|b| c.pack.len() < b.pack.len())
            {
                best = Some(c);
            }
        }
        best
    }
}

/// Blocks for the tiles that the cook's own are too far off for: under 28 dB. One line through four channels can't hold
/// what they have nothing to do with each other: the two slopes of a relief, or four noises in one picture. There
/// each block is written in whichever way is nearest, mostly with a scale of its own for one channel. A tile
/// changes only if that makes it better by half a dB, and no channel is further off than before by more than one step of
/// 255 on average.
pub struct Careful(format::coder::astc::Careful);
impl Default for Careful {
    fn default() -> Self {
        Self(format::coder::astc::Careful::new())
    }
}
impl Careful {
    /// The tile to go on with: `old` itself, or a better one.
    pub fn tile<'a>(&self, old: &'a [u8], source: &Texels) -> Cow<'a, [u8]> {
        if Tile::new(source).error(old) <= 65025.0 / 10f32.powf(LEAST / 10.0) {
            return Cow::Borrowed(old);
        }
        let was = channels(old, source);
        let mut weigh = [1.0; 4];
        // What is best for all together may take from one. Then that one counts for more, and all is done again.
        for _ in 0..16 {
            let new = self.weighed(old, source, weigh);
            let is = channels(&new, source);
            let worse: [bool; 4] = std::array::from_fn(|k| is[k].sqrt() > was[k].sqrt() + 1.0);
            if !worse.contains(&true) {
                let better = is.iter().sum::<f32>() < was.iter().sum::<f32>() * 0.89;
                return if better { Cow::Owned(new) } else { Cow::Borrowed(old) };
            }
            (0..4).filter(|k| worse[*k]).for_each(|k| weigh[k] *= 1.3);
        }
        Cow::Borrowed(old)
    }
    fn weighed(&self, old: &[u8], source: &Texels, weigh: [f32; 4]) -> Vec<u8> {
        let mut new = Vec::with_capacity(AREA);
        for (b, was) in old.as_chunks::<16>().0.iter().enumerate() {
            let at = |x: usize, y: usize| (b / 32 * 4 + y) * SIDE + b % 32 * 4 + x;
            let of = |k, x, y| source.source[at(x, y)][k] as f32;
            let texels = std::array::from_fn(|k| std::array::from_fn(|y| std::array::from_fn(|x| of(k, x, y))));
            let (block, _) = self.0.block(&texels, weigh);
            let (mut before, mut after, mut n) = ([0f32; 4], [0f32; 4], 0);
            // The furthest single texels: where opacity ends, opacity anywhere, and the colour of what is solid.
            let furthest = |block: &[u8; 16], each: &mut dyn FnMut([u8; 4], [u8; 4], bool)| {
                let mut most = [0u8; 3];
                astc_decode::astc_decode_block(block, astc_decode::Footprint::new(4, 4), |x, y, c| {
                    let at = at(x as usize, y as usize);
                    let (from, used) = (source.source[at], source.used[at]);
                    each(c, from, used);
                    if used {
                        let by = c[3].abs_diff(from[3]);
                        if from[3] == 0 || from[3] == 255 && source.opacity {
                            most[0] = most[0].max(by);
                        }
                        most[1] = most[1].max(by);
                        if from[3] == 255 {
                            most[2] = (0..3).map(|k| c[k].abs_diff(from[k])).fold(most[2], u8::max);
                        }
                    }
                });
                most
            };
            let old = furthest(was, &mut |c, from, used| {
                (0..4).for_each(|k| before[k] += (c[k] as f32 - from[k] as f32).powi(2));
                n += used as u32;
            });
            let is = furthest(&block, &mut |c, from, _| {
                (0..4).for_each(|k| after[k] += (c[k] as f32 - from[k] as f32).powi(2));
            });
            // As in [`Limit`], but block by block.
            let fits = is[0] <= old[0].max(EDGE)
                && is[1] <= old[1].saturating_add(8).max(MOST)
                && is[2] <= old[2].saturating_add(COLOUR[1]).max(COLOUR[0]);
            // The old way is one of the new ones, but it looks for its ends a little longer.
            let sum = |v: [f32; 4]| (0..4).map(|k| v[k] * weigh[k]).sum::<f32>();
            new.extend_from_slice(if n > 0 && fits && sum(after) < sum(before) { &block } else { was });
        }
        new
    }
}
/// The mean square of what each channel is off by, over the texels that belong to a picture.
pub fn channels(blocks: &[u8], source: &Texels) -> [f32; 4] {
    let (mut sum, mut n) = ([0f64; 4], 0);
    for (b, block) in blocks.as_chunks::<16>().0.iter().enumerate() {
        astc_decode::astc_decode_block(block, astc_decode::Footprint::new(4, 4), |x, y, c| {
            let i = (b / 32 * 4 + y as usize) * SIDE + b % 32 * 4 + x as usize;
            if source.used[i] {
                (0..4).for_each(|k| sum[k] += (c[k] as f64 - source.source[i][k] as f64).powi(2));
                n += 1;
            }
        });
    }
    sum.map(|v| (v / n.max(1) as f64) as f32)
}

/// A tile of a zone, packed anew.
pub enum Made {
    /// With loss, within its [`Limit`].
    Small(Vec<u8>),
    /// Nothing smaller is good enough, but blocks that are nearer to the source: see [`Careful`].
    Better(Vec<u8>),
    /// As it was.
    Same,
}
/// Packs all tiles of a zone. `old`: their blocks as they were cooked. `sources`: from [`crate::texture::sources`].
pub fn pack_all(old: &[u8], sources: &[Texels]) -> Result<Vec<Made>, String> {
    let old = old.as_chunks::<AREA>().0;
    // Behind those of the pack comes the ground as seen from afar, which the cook paints itself.
    let ground = old.len().checked_sub(sources.len());
    if !ground.is_some_and(|n| n <= 6) {
        return Err(format!(
            "the file has {} texture tiles, its pack {}: another pack?",
            old.len(),
            sources.len()
        ));
    }
    let (tables, o) = (Tables::ours(), Opener::ours());
    let c = Coder {
        tables,
        learnt: o.learnt(),
        maker: o.maker(),
        mean: Costs::new(tables, None),
    };
    let careful = Careful::default();
    old.par_iter()
        .enumerate()
        .map(|(i, old)| {
            let Some(from) = sources.get(i) else {
                return Ok(Made::Same);
            };
            if from.exact {
                return numbers(i, old, from).map(|()| Made::Same);
            }
            let t = Tile::new(from);
            belongs(i, &t, old)?;
            let base = careful.tile(old, from);
            Ok(match (c.fit(&t, &Limit::ours(&t, &base)), base) {
                (Some(c), _) => Made::Small(c.pack),
                (None, Cow::Owned(better)) => Made::Better(better),
                (None, Cow::Borrowed(_)) => Made::Same,
            })
        })
        .collect()
}

/// Does tile `i` of a picture of numbers hold every one of them?
pub fn numbers(i: usize, tile: &[u8], source: &Texels) -> Result<(), String> {
    let Some(at) = source.source.iter().zip(tile).position(|(s, t)| s[0] != *t) else {
        return Ok(());
    };
    let (is, was) = (tile[at], source.source[at][0]);
    Err(format!("texture tile {i} holds numbers: {is} at texel {}, {}, where its source has {was}", at % SIDE, at / SIDE))
}

/// Is tile `i`, as it was cooked, made from this source at all?
fn belongs(i: usize, t: &Tile, old: &[u8]) -> Result<(), String> {
    // Under 20 dB: the few with too much in their channels, or tiles of another pack.
    if t.error(old) > 650.0 && !crate::texture::is_tile(&t.source, old) {
        return Err(format!("texture tile {i} doesn't look like its source: another pack?"));
    }
    Ok(())
}

/// Holds tile `i`, opened again, against its source: an error if it isn't good enough.
pub fn good(i: usize, old: &[u8], new: &[u8], source: &Texels) -> Result<Opacity, String> {
    let t = Tile::new(source);
    belongs(i, &t, old)?;
    Limit::ours(&t, old).check(&t, new).map_err(|e| format!("texture tile {i}: {e}"))
}

/// How far a tile's channels are from those it had, for whoever knows nothing about what they mean.
#[derive(Clone, Copy, Debug, Default)]
pub struct Plain {
    /// The mean of the whole tile, of the channel that moved most.
    pub tile: f32,
    /// The mean of the worst square of 16 texels.
    pub square: f32,
    /// The worst texel.
    pub texel: u8,
}
/// Compares a tile's blocks with those it had. It takes no notice of any source, weight or meaning, only of which
/// texels belong to a picture.
pub fn plain(old: &[u8], new: &[u8], used: &[bool]) -> Plain {
    const SQUARE: usize = 16;
    let open = |blocks: &[u8]| {
        let mut all = vec![[0u8; 4]; AREA];
        for (b, block) in blocks.as_chunks::<16>().0.iter().enumerate() {
            astc_decode::astc_decode_block(block, astc_decode::Footprint::new(4, 4), |x, y, c| {
                all[(b / 32 * 4 + y as usize) * SIDE + b % 32 * 4 + x as usize] = c;
            });
        }
        all
    };
    let (a, b) = (open(old), open(new));
    let mut out = Plain::default();
    let (mut whole, mut texels) = ([0i64; 4], 0);
    for s in 0..(SIDE / SQUARE).pow(2) {
        let (x, y) = (s % (SIDE / SQUARE) * SQUARE, s / (SIDE / SQUARE) * SQUARE);
        let (mut sum, mut n) = ([0i64; 4], 0);
        for i in (0..SQUARE * SQUARE).map(|i| (y + i / SQUARE) * SIDE + x + i % SQUARE).filter(|&i| used[i]) {
            for k in 0..4 {
                sum[k] += b[i][k] as i64 - a[i][k] as i64;
                out.texel = out.texel.max(b[i][k].abs_diff(a[i][k]));
            }
            n += 1;
        }
        // A sliver says little about a mean.
        if n >= SQUARE * 2 {
            out.square = sum.iter().map(|v| v.abs() as f32 / n as f32).fold(out.square, f32::max);
        }
        (0..4).for_each(|k| whole[k] += sum[k]);
        texels += n;
    }
    out.tile = whole.iter().map(|v| v.abs() as f32 / texels.max(1) as f32).fold(0.0, f32::max);
    out
}
