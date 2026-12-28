//! Where a zone's models stand, for the line that loads ahead.
//!
//! A piece of the land lies where its ball is. A model's own shape can stand anywhere in the zone, so to the line it was
//! needed everywhere in it, however far off its nearest copy is. The tables know where all copies stand. The worker that opens
//! a zone hands that on, joined by the 128 metres: that takes half the memory, and of the pieces that are needed soon it
//! makes 0.3 MB more at most.
//!
//! Whatever nobody has said a place of counts as standing everywhere, as before: a model that rides on something that moves,
//! one without copies in the tables, and every model of a zone whose worker says nothing.

use std::collections::BTreeMap;

use stream::costs::{Clump, GroupCost};

use crate::pieces::around;

/// Copies of a model in one cube of so many metres are one ball.
const JOINS: f32 = 128.0;

/// Only the clumps of what `Costs::to_words` made, where they lie. The curve of each has its model's number. It stands here and
/// not beside that, as a change in that file makes the tables of all zones anew: see `build.rs`.
pub fn clumps_in(words: &[u32]) -> Option<&[Clump]> {
    let [groups, clumps, _curves, _rises, rest @ ..] = words else {
        return None;
    };
    let rest = rest.get(*groups as usize * size_of::<GroupCost>() / 4..)?;
    let clumps = rest.get(..*clumps as usize * size_of::<Clump>() / 4)?;
    Some(bytemuck::cast_slice(clumps))
}

/// How far off the nearest copy is, as if it had the size of the model itself, and what size it has.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Near {
    pub metres: f32,
    pub size: f32,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Spots {
    /// Middle and radius in the zone's metres, and the size of the largest copy in it. One model after the other.
    balls: Vec<[f32; 5]>,
    /// By model that stands still, where its balls end.
    ends: Vec<u32>,
    /// A piece, and one of those models of which something is in it. In the order of the pieces.
    inside: Vec<[u32; 2]>,
}

/// By cube of the zone: middle and radius of the ball round what stands in it, and the size of the largest.
type Cubes = BTreeMap<[i32; 3], [f32; 5]>;

impl Spots {
    /// `models`: a piece and a model that is in it, by the numbers of the file, in the order of the pieces:
    /// `Pieces::models`.
    pub fn of(clumps: &[Clump], models: &[[u32; 2]]) -> Spots {
        // By model and cube. None: it rides on something.
        let mut all: BTreeMap<u32, Option<Cubes>> = BTreeMap::new();
        for c in clumps {
            if c.rides != 0 || !c.at.iter().chain([&c.radius, &c.big]).all(|v| v.is_finite()) {
                all.insert(c.curve, None);
                continue;
            }
            let Some(cubes) = all.entry(c.curve).or_insert_with(|| Some(BTreeMap::new())) else {
                continue;
            };
            let [x, y, z] = c.at;
            let (ball, size) = ([x, y, z, c.radius], c.big.exp2());
            let cube = c.at.map(|m| (m / JOINS).floor() as i32);
            let one = cubes.entry(cube).or_insert([x, y, z, c.radius, size]);
            let [x, y, z, r] = around([one[0], one[1], one[2], one[3]], ball);
            *one = [x, y, z, r, one[4].max(size)];
        }
        let (mut out, mut numbers) = (Spots::default(), BTreeMap::new());
        for (model, cubes) in all {
            if let Some(cubes) = cubes {
                numbers.insert(model, out.ends.len() as u32);
                out.balls.extend(cubes.into_values());
                out.ends.push(out.balls.len() as u32);
            }
        }
        // One model that stands anywhere is enough, and the piece does too.
        for same in models.chunk_by(|a, b| a[0] == b[0]) {
            let known: Option<Vec<u32>> = same.iter().map(|m| numbers.get(&m[1]).copied()).collect();
            let known = known.unwrap_or_default();
            out.inside.extend(known.into_iter().map(|m| [same[0][0], m]));
        }
        out
    }

    /// Bytes that it takes in memory.
    pub fn bytes(&self) -> usize {
        size_of_val(&self.balls[..]) + size_of_val(&self.ends[..]) + size_of_val(&self.inside[..])
    }

    /// To pass on from a worker.
    pub fn to_words(&self) -> Vec<u32> {
        let counts = [self.balls.len() as u32, self.ends.len() as u32];
        let mut out = Vec::with_capacity(2 + self.bytes() / 4);
        out.extend(counts);
        out.extend_from_slice(bytemuck::cast_slice(&self.balls));
        out.extend_from_slice(&self.ends);
        out.extend_from_slice(bytemuck::cast_slice(&self.inside));
        out
    }

    /// None if they don't hold together.
    pub fn from_words(words: &[u32]) -> Option<Spots> {
        let [balls, ends, rest @ ..] = words else {
            return None;
        };
        let (a, rest) = rest.split_at_checked((*balls as usize).checked_mul(5)?)?;
        let (b, rest) = rest.split_at_checked(*ends as usize)?;
        let (c, []) = rest.as_chunks::<2>() else {
            return None;
        };
        let out = Spots {
            balls: a.as_chunks::<5>().0.iter().map(|b| b.map(f32::from_bits)).collect(),
            ends: b.to_vec(),
            inside: c.to_vec(),
        };
        // Every model has a ball, and they fill the list.
        let rise = out.ends.first().is_none_or(|&e| e > 0) && out.ends.windows(2).all(|w| w[0] < w[1]);
        let full = out.ends.last().copied().unwrap_or(0) == *balls;
        let there = out.inside.iter().all(|i| i[1] < *ends) && out.inside.is_sorted();
        (rise && full && there).then_some(out)
    }

    /// Pieces of which somebody has said where they stand, and how near the nearest copy of anything in them is to `eye`.
    /// `places`: where the zone stands.
    pub fn near(&self, eye: [f32; 3], places: &[[f32; 3]]) -> impl Iterator<Item = (usize, Near)> {
        // The same as if the zone stood in the middle and there were many eyes.
        let eyes: Vec<[f32; 3]> = places.iter().map(|p| [0, 1, 2].map(|k| eye[k] - p[k])).collect();
        let far = Near { metres: f32::INFINITY, size: 1.0 };
        let nearer = |a: Near, b: Near| if b.metres < a.metres { b } else { a };
        let from = [0].into_iter().chain(self.ends.iter().map(|&e| e as usize));
        let runs = from.zip(&self.ends).map(|(a, &b)| &self.balls[a..b as usize]);
        let models: Vec<Near> = runs
            .map(|balls| {
                let all = balls.iter().flat_map(|b| eyes.iter().map(move |e| (b, e)));
                let near = all.map(|(&[x, y, z, r, size], e)| {
                    let d = [x - e[0], y - e[1], z - e[2]];
                    let metres = d.iter().map(|v| v * v).sum::<f32>().sqrt() - r;
                    Near { metres: metres.max(0.0) / size, size }
                });
                near.fold(far, nearer)
            })
            .collect();
        let same = self.inside.chunk_by(|a, b| a[0] == b[0]);
        same.map(move |s| (s[0][0] as usize, s.iter().map(|i| models[i[1] as usize]).fold(far, nearer)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn clump(model: u32, at: [f32; 3], size: f32, rides: u32) -> Clump {
        Clump { at, radius: 2.0, count: 1.0, curve: model, big: size.log2(), rides, ..Clump::default() }
    }

    fn near(s: &Spots, eye: [f32; 3], places: &[[f32; 3]]) -> Vec<(usize, f32, f32)> {
        s.near(eye, places).map(|(i, n)| (i, n.metres.round(), n.size)).collect()
    }

    #[test]
    fn clumps_are_found_in_the_words_of_the_costs() {
        use stream::costs::Costs;
        let clumps = vec![clump(3, [1.0, 2.0, 3.0], 2.0, 0), clump(9, [4.0; 3], 1.0, 5)];
        let costs = Costs { groups: vec![GroupCost::default(); 5], clumps: clumps.clone(), ..Costs::default() };
        let words = costs.to_words();
        assert_eq!(clumps_in(&words), Some(&clumps[..]));
        assert_eq!([clumps_in(&words[..20]), clumps_in(&[])], [None; 2]);
    }

    #[test]
    fn a_model_counts_by_its_nearest_copy() {
        let clumps = [clump(1, [1_000.0, 0.0, 0.0], 1.0, 0), clump(1, [0.0, 0.0, 300.0], 1.0, 0), clump(2, [0.0, 502.0, 0.0], 1.0, 0)];
        let s = Spots::of(&clumps, &[[0, 1], [3, 1], [3, 2], [5, 2]]);
        let from = |eye| near(&s, eye, &[[0.0; 3]]);
        assert_eq!(from([0.0; 3]), [(0, 298.0, 1.0), (3, 298.0, 1.0), (5, 500.0, 1.0)]);
        assert_eq!(from([1_000.0, 0.0, 10.0])[0], (0, 8.0, 1.0));
        assert_eq!(from([0.0, 502.0, 0.0])[1], (3, 0.0, 1.0), "never below nothing");
        // The zone stands in two places, and the nearer one counts.
        assert_eq!(near(&s, [0.0; 3], &[[0.0; 3], [0.0, 0.0, -300.0]])[0], (0, 0.0, 1.0));
    }

    #[test]
    fn a_large_copy_is_needed_from_farther_off() {
        let s = Spots::of(&[clump(1, [402.0, 0.0, 0.0], 4.0, 0)], &[[0, 1]]);
        assert_eq!(near(&s, [0.0; 3], &[[0.0; 3]]), [(0, 100.0, 4.0)]);
    }

    #[test]
    fn what_rides_or_was_never_said_stands_everywhere() {
        // 1 has a copy that rides, and it's told before and after one that stands. 3 has none.
        let clumps = [clump(1, [9.0; 3], 1.0, 0), clump(1, [9.0; 3], 1.0, 4), clump(1, [9.0; 3], 1.0, 0), clump(2, [9.0; 3], 1.0, 0)];
        let s = Spots::of(&clumps, &[[0, 1], [1, 2], [2, 1], [2, 2], [3, 2], [3, 3]]);
        assert_eq!(near(&s, [9.0; 3], &[[0.0; 3]]), [(1, 0.0, 1.0)], "only the piece with nothing but model 2");
        assert_eq!(near(&Spots::default(), [0.0; 3], &[[0.0; 3]]), []);
        let odd = Spots::of(&[clump(1, [f32::NAN, 0.0, 0.0], 1.0, 0)], &[[0, 1]]);
        assert_eq!(near(&odd, [0.0; 3], &[[0.0; 3]]), []);
    }

    #[test]
    fn copies_that_are_joined_never_look_farther_off_than_they_are() {
        let mut dice = 7u64;
        let mut roll = |n: u64| {
            dice ^= dice << 13;
            dice ^= dice >> 7;
            dice ^= dice << 17;
            (dice % n) as f32
        };
        let clumps: Vec<Clump> = (0..400).map(|i| clump(i % 5, [roll(900), roll(90), roll(900)], 0.5 + roll(8), 0)).collect();
        let s = Spots::of(&clumps, &[[0, 0], [1, 1], [2, 2], [3, 3], [4, 4]]);
        assert!(s.balls.len() < 330, "{} of 400 are left", s.balls.len());
        for _ in 0..50 {
            let eye = [roll(2_000) - 500.0, roll(200), roll(2_000) - 500.0];
            for (i, n) in s.near(eye, &[[0.0; 3]]) {
                let own = clumps.iter().filter(|c| c.curve == i as u32);
                let metres = own.map(|c| ((0..3).map(|k| (c.at[k] - eye[k]).powi(2)).sum::<f32>().sqrt() - c.radius).max(0.0) / c.big.exp2());
                let truly = metres.fold(f32::INFINITY, f32::min);
                assert!(n.metres <= truly + 0.01, "{} for {truly}", n.metres);
            }
        }
    }

    #[test]
    fn words_come_back_as_they_were_and_odd_ones_not_at_all() {
        let clumps = [clump(1, [1.0, 2.0, 3.0], 1.0, 0), clump(7, [500.0, 0.0, 0.0], 2.0, 0)];
        let s = Spots::of(&clumps, &[[0, 1], [4, 1], [4, 7]]);
        let words = s.to_words();
        assert_eq!(words.len() * 4, s.bytes() + 8);
        assert_eq!(Spots::from_words(&words), Some(s));
        assert_eq!(Spots::from_words(&Spots::default().to_words()), Some(Spots::default()));
        assert!((0..words.len()).all(|n| n + 2 == words.len() || n + 4 == words.len() || n + 6 == words.len() || Spots::from_words(&words[..n]).is_none()));
        for (at, to) in [(0, 1), (0, u32::MAX), (1, 1), (12, 2), (13, 0), (words.len() - 1, 2)] {
            let mut odd = words.clone();
            odd[at] = to;
            assert_eq!(Spots::from_words(&odd), None, "{to} at {at}");
        }
    }
}
