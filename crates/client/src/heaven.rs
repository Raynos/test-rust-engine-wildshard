//! The one sky of the whole world outdoors: `wgsl/heaven.wgsl` paints it, and this says with which colours. It is the trailer's sky by
//! day, the same blue and the same clouds everywhere. A zone only leans it a little towards its own colours, softly from its middle to
//! its neighbour's, and lets its haze lie along the horizon, where its land goes over into it. The sun stands where its light comes from.
//!
//! Every zone has an exposure and a table of final colours of its own, and the same light would be another blue in each. So the sky has
//! the engine's curve everywhere, and what a zone brings to it goes through that zone's own table first and back through this curve.

use crate::brief::GRADE_WORDS;
use glam::{Mat3, Vec3};
use gpu::rows::{CELL_METRES, GRADE_SIDE, Heaven, ZoneRow};

/// The trailer's sky, for the engine's curve: what its own film curve makes of `SKY` in zones/village/shaders/index.ts.
const ZENITH: Vec3 = Vec3::new(0.053, 0.183, 0.567);
const HORIZON: Vec3 = Vec3::new(0.335, 0.568, 0.939);
const WARM: Vec3 = Vec3::new(1.25, 0.90, 0.50);
const GLOW: Vec3 = Vec3::new(1.40, 1.02, 0.55);
const LIT: Vec3 = Vec3::new(1.70, 1.37, 0.99);
const SHADE: Vec3 = Vec3::new(0.313, 0.430, 0.666);
/// The village's sunlight, with its exposure.
const SUNLIGHT: Vec3 = Vec3::new(3.6, 3.24, 2.66);
/// How strongly what is over white glows round the sun.
pub const GLOWS: f32 = 0.1;

/// How far the sky goes to a zone's own colours in its middle, as the eye sees the way: a tenth of the light isn't nine tenths of it.
const LEANS: f32 = 0.25;
/// A zone's colours count as at most so many times darker or brighter than the world's.
const DARKEST: f32 = 1.0 / 60.0;
const BRIGHTEST: f32 = 2.5;
/// Metres from a zone's middle to where its neighbour begins to count, for its colours and its sun, and for its haze. In between lies the strip.
const LEANS_FROM: f32 = 40.0;
const HAZE_FROM: f32 = 170.0;
/// The sky over a zone that is lit for the evening: the same with the same clouds, dimmer and a little violet. It comes on from so many
/// metres before that zone's border on, and is whole so many metres past it.
const DUSK_FROM: f32 = 551.0;
const DUSK_WHOLE: f32 = 150.0;
const VIOLET: Vec3 = Vec3::new(1.04, 0.88, 1.10);
/// Seconds in which most of a change is through, so that one who flies very fast sees none.
const SLOWLY: f32 = 0.8;

/// What a zone brings to the world's sky, for the engine's curve.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Air {
    zenith: Vec3,
    horizon: Vec3,
    haze: Vec3,
    /// The same towards the sun, and how narrow that is.
    warm: Vec3,
    power: f32,
    /// How much of what stands at the far side of the zone its haze hides.
    thick: f32,
    sun: Vec3,
    /// How strong its sunlight is, against the village's, and of which colour.
    strength: Vec3,
}

const IN: Mat3 = Mat3::from_cols_array(&[0.597_19, 0.076, 0.0284, 0.354_58, 0.908_34, 0.133_83, 0.048_23, 0.015_66, 0.837_77]);
const OUT: Mat3 = Mat3::from_cols_array(&[1.604_75, -0.102_08, -0.003_27, -0.531_08, 1.108_13, -0.072_76, -0.073_67, -0.006_05, 1.076_02]);

/// The engine's curve, as `aces` in tone.wgsl, before the step to screen colours.
fn curve(c: Vec3) -> Vec3 {
    let v = IN * (c / 0.6);
    let up = v * (v + Vec3::splat(0.024_578_6)) - Vec3::splat(0.000_090_537);
    let down = v * (v * 0.983_729 + Vec3::splat(0.432_951)) + Vec3::splat(0.238_081);
    (OUT * (up / down)).clamp(Vec3::ZERO, Vec3::ONE)
}

/// The light that it makes this of.
fn back(c: Vec3) -> Vec3 {
    let one = |y: f32| {
        // Nothing gives more than white, so the brightest is a little below it.
        let y = y.clamp(0.0, 0.96);
        let (a, b, c) = (1.0 - 0.983_729 * y, 0.024_578_6 - 0.432_951 * y, -0.000_090_537 - 0.238_081 * y);
        (-b + (b * b - 4.0 * a * c).sqrt()) / (2.0 * a)
    };
    let v = OUT.inverse() * c;
    (IN.inverse() * Vec3::new(one(v.x), one(v.y), one(v.z)) * 0.6).max(Vec3::ZERO)
}

/// What a table of final colours makes of light, as `ws_grade` in tone.wgsl looks it up, before the step to screen colours.
fn graded(table: &[u32], light: Vec3) -> Vec3 {
    let side = GRADE_SIDE as usize;
    let last = (side - 1) as f32;
    let place = |v: f32| (((v.max(0.0) + 1.0 / 1024.0).log2() + 10.0) * (last / 16.0)).clamp(0.0, last);
    let at = light.to_array().map(place);
    let first = at.map(|v| (v as usize).min(side - 2));
    let mut sum = Vec3::ZERO;
    for corner in 0..8usize {
        let step = [corner & 1, corner >> 1 & 1, corner >> 2];
        let mut share = 1.0;
        for k in 0..3 {
            let over = at[k] - first[k] as f32;
            share *= if step[k] == 1 { over } else { 1.0 - over };
        }
        let [r, g, b] = [0, 1, 2].map(|k| first[k] + step[k]);
        let word = table[(b * side + g) * side + r];
        sum += share * Vec3::from([0, 8, 16].map(|bit| (word >> bit & 255) as f32 / 255.0));
    }
    sum.map(|s| if s <= 0.040_45 { s / 12.92 } else { ((s + 0.055) / 1.055).powf(2.4) })
}

impl Air {
    /// `row`: the light of a zone's first space. `table`: its final colours, if they are there and it has any.
    pub fn of(row: &ZoneRow, table: Option<&[u32]>) -> Air {
        let table = table.filter(|t| t.len() >= GRADE_WORDS);
        let seen = |c: [f32; 4]| {
            let light = Vec3::new(c[0], c[1], c[2]) * row.sun_col[3];
            back(table.map_or_else(|| curve(light), |t| graded(t, light)))
        };
        let haze = seen(row.fog);
        // Through its whole square, at the height of its middle.
        let depth = row.fog[3] * (CELL_METRES - row.sun_dir[3]).max(0.0);
        let left = (-depth * depth - row.sky_zenith[3] * CELL_METRES).exp().max(row.amb_up[3]);
        let [x, y, z, _] = row.sun_dir;
        let [r, g, b, exposure] = row.sun_col;
        Air {
            zenith: seen(row.sky_zenith),
            horizon: seen(row.sky_horizon),
            haze,
            warm: if row.sun_fog[3] > 0.0 { seen(row.sun_fog) } else { haze },
            power: row.sun_fog[3].max(1.0),
            thick: 1.0 - left,
            sun: Vec3::new(x, y, z).normalize_or(Vec3::Y),
            strength: Vec3::new(r, g, b) * exposure / SUNLIGHT,
        }
    }
}

/// All that zones change. Colours are the logarithms of how many times the world's they are, or of their light, so that halfway looks
/// like halfway.
#[derive(Clone, Copy, Debug, PartialEq)]
struct Colours {
    zenith: Vec3,
    horizon: Vec3,
    strength: Vec3,
    haze: Vec3,
    warm: Vec3,
    power: f32,
    thick: f32,
    sun: Vec3,
    dusk: Vec3,
}

/// `evening`: for a zone that is lit for the evening, how much of the light its sky has. What the darkest one near makes of it.
fn dusk(cell: [i32; 2], at: [f32; 2], evening: impl Fn([i32; 2]) -> Option<f32>) -> Vec3 {
    let mut darkest = Vec3::ZERO;
    for x in -2..=2 {
        for z in -2..=2 {
            let Some(light) = evening([cell[0] + x, cell[1] + z]) else { continue };
            let whole = CELL_METRES * 0.5 - DUSK_WHOLE;
            let [dx, dz] = [(x, at[0]), (z, at[1])].map(|(n, at)| ((n as f32 * CELL_METRES - at).abs() - whole).max(0.0));
            let t = (1.0 - dx.hypot(dz) / (DUSK_FROM + DUSK_WHOLE)).clamp(0.0, 1.0);
            // Even steps in the logarithm of light are even ones on the screen, so no part of the way has more of it than another.
            let own = (light * VIOLET).map(f32::ln) * t;
            if own.y < darkest.y {
                darkest = own;
            }
        }
    }
    darkest
}

fn logs(c: Vec3) -> Vec3 {
    c.max(Vec3::splat(1e-3)).map(f32::ln)
}

fn lean(own: Vec3, world: Vec3) -> Vec3 {
    // A very pure blue has no red at all on the way back through the curve, and a cloud lit by it would be green. So no colour of three
    // counts as less than half of what it is in the world's sky at that brightness.
    let own = own.max(world * (0.5 * own.max_element() / world.max_element()));
    LEANS * (own / world).clamp(Vec3::splat(DARKEST), Vec3::splat(BRIGHTEST)).map(f32::ln)
}

impl Colours {
    /// `of`: the air of the zone in a cell, or nothing where the world ends. There the rest counts for all.
    fn at(cell: [i32; 2], at: [f32; 2], of: impl Fn([i32; 2]) -> Option<Air>, evening: impl Fn([i32; 2]) -> Option<f32>) -> Option<Colours> {
        // Every zone's once: the places are the same wherever the blend starts.
        let near = crate::skies::shares_from(0.0, cell, at, |_| true).map(|(c, _)| (c, of(c)));
        let of = |c: [i32; 2]| near.iter().find(|n| n.0 == c).and_then(|n| n.1);
        of(cell)?;
        let mean = |from: f32, what: fn(&Air) -> Vec3| {
            let mut sum = Vec3::ZERO;
            for (c, share) in crate::skies::shares_from(from, cell, at, |c| of(c).is_some()) {
                if let Some(air) = of(c).filter(|_| share > 0.0) {
                    sum += what(&air) * share;
                }
            }
            sum
        };
        let odd = mean(HAZE_FROM, |a| Vec3::new(a.power, a.thick, 0.0));
        Some(Colours {
            zenith: mean(LEANS_FROM, |a| lean(a.zenith, ZENITH)),
            horizon: mean(LEANS_FROM, |a| lean(a.horizon, HORIZON)),
            strength: mean(LEANS_FROM, |a| lean(a.strength, Vec3::ONE)),
            haze: mean(HAZE_FROM, |a| logs(a.haze)),
            warm: mean(HAZE_FROM, |a| logs(a.warm)),
            power: odd.x,
            thick: odd.y,
            sun: mean(LEANS_FROM, |a| a.sun).normalize_or(Vec3::Y),
            dusk: dusk(cell, at, evening),
        })
    }

    fn towards(self, to: Colours, k: f32) -> Colours {
        let mix = |a: Vec3, b: Vec3| a + (b - a) * k;
        Colours {
            zenith: mix(self.zenith, to.zenith),
            horizon: mix(self.horizon, to.horizon),
            strength: mix(self.strength, to.strength),
            haze: mix(self.haze, to.haze),
            warm: mix(self.warm, to.warm),
            power: self.power + (to.power - self.power) * k,
            thick: self.thick + (to.thick - self.thick) * k,
            sun: mix(self.sun, to.sun).normalize_or(to.sun),
            dusk: mix(self.dusk, to.dusk),
        }
    }

    /// What heaven.wgsl reads, but for its last row.
    fn rows(&self, time: f32) -> Heaven {
        let exp = |v: Vec3| v.map(f32::exp);
        let [zenith, horizon, strength] = [self.zenith, self.horizon, self.strength].map(|c| exp(c + self.dusk));
        // On a cloud falls the sun, and the light of all the sky.
        let round = exp((self.zenith + self.horizon) * 0.5 + self.dusk);
        let sunny = exp((self.horizon + self.strength) * 0.5 + self.dusk);
        // It stands high where little gets through it, and else only as a thin line.
        let ends = 40.0 - 26.0 * self.thick;
        let blown = (time * std::f32::consts::TAU / 1200.0).sin() * 600.0 / std::f32::consts::PI;
        [
            (ZENITH * zenith).extend(blown).into(),
            (HORIZON * horizon).extend(ends).into(),
            (WARM * sunny).extend(0.0).into(),
            self.sun.extend(0.0).into(),
            (GLOW * strength).extend(12.0).into(),
            (LIT * sunny).extend(0.0).into(),
            (SHADE * round).extend(0.0).into(),
            exp(self.haze).extend(0.25 + 0.75 * self.thick).into(),
            exp(self.warm).extend(self.power).into(),
            [0.0; 4],
        ]
    }
}

/// The sky that the camera sees: what changes in it, changes slowly.
#[derive(Clone, Copy, Debug, Default)]
pub struct Sky {
    now: Option<Colours>,
}

impl Sky {
    /// Moves on by `dt` seconds, or at once with None, and gives what heaven.wgsl reads.
    /// `of` and `evening`: what the zone in a cell brings to it, and `Look::evening`.
    pub fn step(
        &mut self,
        cell: [i32; 2],
        at: [f32; 2],
        of: impl Fn([i32; 2]) -> Option<Air>,
        evening: impl Fn([i32; 2]) -> Option<f32>,
        dt: Option<f32>,
        time: f32,
    ) -> Heaven {
        if let Some(to) = Colours::at(cell, at, of, evening) {
            let k = dt.map_or(1.0, |dt| 1.0 - (-dt / SLOWLY).exp());
            self.now = Some(self.now.map_or(to, |now| now.towards(to, k)));
        }
        self.now.map_or_else(Heaven::default, |now| now.rows(time))
    }

    /// Where the sun stands.
    pub fn sun(&self) -> Option<Vec3> {
        self.now.map(|n| n.sun)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(light: f32, sun: Vec3) -> ZoneRow {
        ZoneRow {
            sun_dir: sun.normalize().extend(0.0).into(),
            sun_col: [5.0, 4.5, 3.7, 0.72],
            sky_zenith: [light * 0.075, light * 0.205, light * 0.56, 0.0],
            sky_horizon: [light * 0.5, light * 0.7, light * 0.95, 0.0],
            fog: [light * 0.5, light * 0.6, light * 0.7, 0.002],
            ..Default::default()
        }
    }

    #[test]
    fn the_curve_goes_there_and_back() {
        for c in [ZENITH, HORIZON, Vec3::new(0.01, 0.03, 0.02), Vec3::new(0.9, 0.5, 0.2)] {
            let again = back(curve(c));
            assert!((again - c).abs().max_element() < 2e-3 * c.max_element().max(0.1), "{c} {again}");
        }
    }

    #[test]
    fn a_table_of_the_engines_own_curve_changes_nothing() {
        let side = GRADE_SIDE as usize;
        let light = |i: usize| (i as f32 / 31.0 * 16.0 - 10.0).exp2() - 1.0 / 1024.0;
        let srgb = |v: f32| if v <= 0.003_130_8 { v * 12.92 } else { 1.055 * v.powf(1.0 / 2.4) - 0.055 };
        let word = |i: usize| {
            let c = curve(Vec3::new(light(i % side), light(i / side % side), light(i / side / side))).to_array();
            (0..3).map(|k| ((srgb(c[k]) * 255.0).round() as u32) << (8 * k)).sum()
        };
        let table: Vec<u32> = (0..GRADE_WORDS).map(word).collect();
        let day = row(1.0, Vec3::Y);
        let (own, none) = (Air::of(&day, Some(&table)), Air::of(&day, None));
        assert!((own.haze - none.haze).abs().max_element() < 0.03, "{} {}", own.haze, none.haze);
    }

    /// Day beside deepest night: over the whole way from middle to middle no step of a metre can be seen, and the night's sky is no
    /// other sky, only a darker one.
    #[test]
    fn from_day_to_night_the_sky_leans_softly_and_only_a_little() {
        let day = Air::of(&row(1.0, Vec3::new(1.0, 1.0, 0.0)), None);
        let night = Air::of(&row(0.01, Vec3::new(-1.0, 1.0, 0.3)), None);
        let of = |c: [i32; 2]| Some(if c[0] == 0 { day } else { night });
        let at = |x: f32| {
            let cell = (x / CELL_METRES).round();
            Sky::default().step([cell as i32, 0], [x - cell * CELL_METRES, 0.0], of, |_| None, None, 0.0)
        };
        let (first, last) = (at(0.0), at(CELL_METRES));
        assert!(last[0][2] / first[0][2] > 0.3 && last[0][2] < first[0][2], "{first:?} {last:?}");
        let mut before = first;
        for x in 1..=CELL_METRES as i32 {
            let now = at(x as f32);
            for k in [0, 1, 2, 5, 6] {
                let step = (0..3).map(|i| (now[k][i] / before[k][i]).ln().abs()).fold(0.0, f32::max);
                assert!(step < 0.012, "row {k} at {x} m: {step}");
            }
            let turn = Vec3::from_slice(&before[3]).dot(Vec3::from_slice(&now[3])).min(1.0).acos();
            assert!(turn < 0.015, "the sun at {x} m: {turn}");
            before = now;
        }
    }

    /// A city in its evening: from a whole zone's width before its border on the sky dims, with no step of a metre that could be seen, and
    /// the other way from it all is day.
    #[test]
    fn the_evening_comes_on_over_a_whole_zone_before_its_border() {
        let day = Air::of(&row(1.0, Vec3::Y), None);
        let at = |x: f32| {
            let cell = (x / CELL_METRES).round();
            let evening = |c: [i32; 2]| (c == [3, 0]).then_some(0.4);
            Sky::default().step([cell as i32, 0], [x - cell * CELL_METRES, 30.0], |_| Some(day), evening, None, 0.0)
        };
        let border = 2.5 * CELL_METRES;
        let (first, last) = (at(0.0), at(3.0 * CELL_METRES));
        let same = |a: Heaven, b: Heaven| a.as_flattened().iter().zip(b.as_flattened()).all(|(a, b)| (a - b).abs() < 1e-4);
        assert!(same(at(border - CELL_METRES - 1.0), first));
        assert!((last[0][1] / first[0][1] - 0.4 * VIOLET.y).abs() < 1e-3, "{last:?}");
        assert!(same(at(border + DUSK_WHOLE + 1.0), last) && same([last[7]; 10], [first[7]; 10]), "the haze is the land's");
        let mut before = first;
        for x in 0..(3.0 * CELL_METRES) as i32 {
            let now = at(x as f32);
            for k in [0, 1, 5, 6] {
                let step = (before[k][1] / now[k][1]).ln();
                assert!((-1e-4..0.003).contains(&step), "row {k} at {x} m: {step}");
            }
            before = now;
        }
    }

    #[test]
    fn who_is_put_elsewhere_has_its_sky_at_once_and_a_flyer_a_moment_later() {
        let (a, b) = (Air::of(&row(1.0, Vec3::Y), None), Air::of(&row(0.05, Vec3::X), None));
        let of = |c: [i32; 2]| Some(if c[0] == 0 { a } else { b });
        let mut s = Sky::default();
        let day = s.step([0, 0], [0.0; 2], of, |_| None, None, 0.0);
        let soon = s.step([5, 0], [0.0; 2], of, |_| None, Some(1.0 / 60.0), 0.0);
        assert!((soon[0][2] / day[0][2] - 1.0).abs() < 0.03);
        let there = s.step([5, 0], [0.0; 2], of, |_| None, None, 0.0);
        assert!(there[0][2] < day[0][2] * 0.8);
        for _ in 0..900 {
            s.step([0, 0], [0.0; 2], of, |_| None, Some(1.0 / 60.0), 0.0);
        }
        assert!((s.step([0, 0], [0.0; 2], of, |_| None, Some(0.0), 0.0)[0][2] - day[0][2]).abs() < 1e-3);
    }
}
