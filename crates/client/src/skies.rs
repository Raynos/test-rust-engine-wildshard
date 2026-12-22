//! Whose sky the camera sees. In the middle of a zone it is that zone's own. Over the road strip
//! between two zones one blends into the other, by where the camera is, so it stands still when
//! the camera does. Only what surrounds the camera blends; every zone's land keeps its light.

use gpu::rows::CELL_METRES;

/// Metres from a zone's centre to where the blend starts. It ends as far inside the next one.
const STARTS: f32 = 250.0;
/// Seconds a sky needs to come or go at the least, for jumps and very fast flight.
const LEAST: f32 = 0.3;

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Sky {
    pub cell: [i32; 2],
    /// All of them together make 1. The first is never 0.
    pub share: f32,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Skies {
    pub shown: [Sky; 4],
}

/// How much of the neighbour beyond the nearer edge belongs to a place, from 0 to a half.
fn across(at: f32) -> f32 {
    let t = ((at.abs() - STARTS) / (CELL_METRES - 2.0 * STARTS)).clamp(0.0, 0.5);
    t * t * (3.0 - 2.0 * t)
}

/// What belongs to a place. At a corner four zones meet.
fn wanted(cell: [i32; 2], at: [f32; 2], is_zone: impl Fn([i32; 2]) -> bool) -> [Sky; 4] {
    let [x, z] = at.map(across);
    let [to_x, to_z] = at.map(|v| if v < 0.0 { -1 } else { 1 });
    let mut out = [
        (0, 0, (1.0 - x) * (1.0 - z)),
        (to_x, 0, x * (1.0 - z)),
        (0, to_z, (1.0 - x) * z),
        (to_x, to_z, x * z),
    ]
    .map(|(dx, dz, share)| Sky {
        cell: [cell[0] + dx, cell[1] + dz],
        share,
    });
    for s in &mut out[1..] {
        if s.share > 0.0 && !is_zone(s.cell) {
            s.share = 0.0; // the end of the world
        }
    }
    whole(out)
}

/// How much light each sky gives, so that halfway from day to night also looks like halfway:
/// the eye sees a tenth of the light as far more than a tenth. `light` is how bright each is.
pub fn shares_of_light(shares: [f32; 4], light: [f32; 4]) -> [f32; 4] {
    let most = light.into_iter().fold(1e-6, f32::max);
    let mut out = shares;
    for (o, l) in out.iter_mut().zip(light) {
        *o *= (l / most).max(1e-3).powf(-0.25);
    }
    let sum: f32 = out.iter().sum();
    out.map(|o| o / sum)
}

fn whole(mut skies: [Sky; 4]) -> [Sky; 4] {
    let sum: f32 = skies.iter().map(|s| s.share).sum();
    for s in &mut skies {
        s.share /= sum;
    }
    skies
}

impl Skies {
    /// Moves towards what belongs to the place. `dt` is in seconds, or None to be there at once.
    /// True while it is still on its way.
    pub fn step(
        &mut self,
        cell: [i32; 2],
        at: [f32; 2],
        is_zone: impl Fn([i32; 2]) -> bool,
        dt: Option<f32>,
    ) -> bool {
        let wanted = wanted(cell, at, is_zone);
        let most = dt.map_or(2.0, |dt| dt / LEAST);
        let mut all = [Sky::default(); 8];
        let mut used = 0;
        let share_in = |list: &[Sky; 4], cell| {
            let same = list.iter().filter(|s| s.cell == cell);
            same.map(|s| s.share).sum::<f32>()
        };
        let mut late = false;
        for s in self.shown.iter().chain(&wanted) {
            if s.share <= 0.0 || all[..used].iter().any(|a| a.cell == s.cell) {
                continue;
            }
            let (from, to) = (share_in(&self.shown, s.cell), share_in(&wanted, s.cell));
            late |= (to - from).abs() > most + 1e-4;
            all[used] = Sky {
                cell: s.cell,
                share: from + (to - from).clamp(-most, most),
            };
            used += 1;
        }
        all.sort_unstable_by(|a, b| b.share.total_cmp(&a.share));
        self.shown = whole([all[0], all[1], all[2], all[3]]);
        late
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const EDGE: f32 = CELL_METRES / 2.0;

    fn share(s: &Skies, cell: [i32; 2]) -> f32 {
        let same = s.shown.iter().filter(|s| s.cell == cell);
        same.map(|s| s.share).sum()
    }

    fn at(cell: [i32; 2], x: f32, z: f32) -> Skies {
        let mut s = Skies::default();
        s.step(cell, [x, z], |_| true, None);
        s
    }

    #[test]
    fn the_blend_is_the_same_from_both_sides() {
        assert_eq!(share(&at([0, 0], 249.0, 10.0), [0, 0]), 1.0);
        let (a, b) = (at([0, 0], EDGE, 0.0), at([1, 0], -EDGE, 0.0));
        for cell in [[0, 0], [1, 0]] {
            assert!((share(&a, cell) - 0.5).abs() < 1e-5);
            assert!((share(&b, cell) - 0.5).abs() < 1e-5);
        }
        let (a, b) = (at([0, 0], 270.0, 0.0), at([1, 0], -270.0, 0.0));
        assert!((share(&a, [0, 0]) - share(&b, [1, 0])).abs() < 1e-5);
    }

    #[test]
    fn halfway_to_the_night_looks_like_halfway() {
        let [day, night, ..] = shares_of_light([0.5, 0.5, 0.0, 0.0], [1.0, 0.01, 0.0, 0.0]);
        let seen = (day + night * 0.01).sqrt(); // about what the eye makes of it
        assert!((0.45..0.6).contains(&seen), "{seen}");
        assert!((day + night - 1.0).abs() < 1e-5);
        let alone = shares_of_light([1.0, 0.0, 0.0, 0.0], [0.01, 0.0, 0.0, 0.0]);
        assert_eq!(alone, [1.0, 0.0, 0.0, 0.0]);
    }

    #[test]
    fn at_a_corner_all_four_are_there() {
        let s = at([0, 0], EDGE, -EDGE);
        for cell in [[0, 0], [1, 0], [0, -1], [1, -1]] {
            assert!((share(&s, cell) - 0.25).abs() < 1e-5);
        }
    }

    #[test]
    fn nothing_jumps_on_a_walk_or_in_a_dive() {
        let mut s = at([0, 0], 200.0, 0.0);
        let mut before = 1.0;
        // 2,000 m/s straight across a border, at 120 frames a second.
        for i in 0..60 {
            let x = 200.0 + i as f32 * 2000.0 / 120.0;
            let cell = (x / CELL_METRES).round() as i32;
            let inside = [x - cell as f32 * CELL_METRES, 0.0];
            s.step([cell, 0], inside, |_| true, Some(1.0 / 120.0));
            let now = share(&s, [0, 0]);
            assert!((now - before).abs() < 0.06, "{before} to {now} at {x}");
            before = now;
        }
        assert_eq!(before, 0.0);
    }

    #[test]
    fn a_jump_takes_a_moment_and_ends() {
        let mut s = at([0, 0], 0.0, 0.0);
        let mut frames = 0;
        while s.step([5, 5], [0.0, 0.0], |_| true, Some(1.0 / 60.0)) {
            frames += 1;
            assert!(frames < 60);
        }
        assert!((15..=20).contains(&frames), "{frames}");
        assert!((share(&s, [5, 5]) - 1.0).abs() < 1e-3);
    }

    #[test]
    fn past_the_last_zone_nothing_blends_in() {
        let mut s = Skies::default();
        s.step([0, 0], [EDGE, 0.0], |c| c == [0, 0], None);
        assert_eq!(share(&s, [0, 0]), 1.0);
    }
}
