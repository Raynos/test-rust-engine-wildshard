//! How far off copies of models stand that nothing coarser replaces: pots, stalls, most trees. Each leaves at its own distance,
//! one after the other (`ws_left` in cut.wgsl). In a dense city more of them are near enough than the card's lists hold. Then
//! all those distances shrink by one number, [`Thin::now`], until the rest finds room: the furthest go first, one by one.
//!
//! Without this the card itself leaves out all copies of a zone at once (crowd.wgsl), and since it decides anew in each picture,
//! they could blink. That stays the last way out.

use gpu::rows::PoolSizes;

/// How full the fullest list may get before the distances shrink, and how empty it must be before they grow. In between nothing
/// changes, so nothing blinks. They aim for the middle.
const FULL: [f32; 2] = [0.75, 0.85];
const AIM: f32 = 0.8;
/// Shares of the distances that a second takes away and gives back at most.
const GOES_PER_S: f32 = 0.15;
const COMES_PER_S: f32 = 0.02;
/// They never shrink to less.
const LEAST: f32 = 0.2;
/// The lists of clusters and triangles count between these qualities of copies, wholly from the second one on. Before that
/// coarser shapes make room, and nothing has to go.
const COARSE: [f32; 2] = [0.7, 0.5];

pub struct Thin {
    share: f32,
    goal: f32,
    /// The share that each of the last 64 pictures was drawn with.
    drawn: [f32; 64],
    /// The first picture with the present share, if that came at once.
    since: u64,
    /// Another change is coming at once: a picture for comparing has to wait for it.
    seeks: bool,
}

impl Default for Thin {
    fn default() -> Self {
        Thin { share: 1.0, goal: 1.0, drawn: [1.0; 64], since: 0, seeks: false }
    }
}

/// What the card counted in one picture: `GpuSample` has them all.
#[derive(Clone, Copy, Default)]
pub struct Counts {
    pub portions: u32,
    pub copies_looked_at: u32,
    /// `GpuSample::full`.
    pub full: f32,
}

/// How much of the lists that copies fill are taken. `first_copy`: so many rows of instances are taken by others.
/// `quality`: how much of their detail copies keep.
pub fn load(s: Counts, sizes: &PoolSizes, first_copy: u32, quality: f32) -> f32 {
    let part = |n: u32, room: u32| n as f32 / room.max(1) as f32;
    // Each copy has a portion of its own at least, and a row among the instances.
    let copies = part(s.portions, sizes.chores).max(part(s.portions.min(sizes.chores), sizes.instances.saturating_sub(first_copy)));
    let coarse = ((COARSE[0] - quality) / (COARSE[0] - COARSE[1])).clamp(0.0, 1.0);
    copies.max(part(s.copies_looked_at, sizes.spots)).max(s.full * coarse)
}

/// The same for the plants of fields alone, of the triangles that a view leaves them on a lean computer: `PoolSizes::for_plants`. `short`:
/// even so not all else found room, so there would be more of it.
pub fn plants(triangles: u32, others: u32, short: bool, sizes: &PoolSizes) -> f32 {
    let others = if short { others + others / 8 } else { others };
    triangles as f32 / sizes.for_plants(others) * FULL[1]
}

impl Thin {
    /// The camera is somewhere else: nobody has seen this place yet. `frame`: the first picture of it.
    pub fn jumped(&mut self, frame: u64) {
        *self = Thin { since: frame, drawn: self.drawn, ..Thin::default() };
    }

    /// What picture `frame` is drawn with, 1 where all find room.
    pub fn now(&mut self, frame: u64) -> f32 {
        self.drawn[(frame % 64) as usize] = self.share;
        self.share
    }

    /// Is the share found? What only slides doesn't count: nobody waits for that.
    pub fn is_calm(&self) -> bool {
        !self.seeks
    }

    /// What the card counted in a picture, a few pictures later. `at_once`: nobody sees it change.
    pub fn counted(&mut self, frame: u64, load: f32, at_once: bool) {
        let was = self.drawn[(frame % 64) as usize];
        if frame < self.since {
            return;
        }
        // The number of copies grows with the square of their distance, nearly.
        let goal = (was * (AIM / load.max(1e-3)).sqrt()).clamp(LEAST, 1.0);
        let fits = (load <= FULL[1] || was <= LEAST) && (load >= FULL[0] || was >= 1.0);
        self.seeks = at_once && !fits;
        // While all of a zone's copies are missing for want of room, any other picture is better.
        if (at_once || load > 1.0) && !fits {
            // Two pictures in a row can't both answer: the counts of those already drawn say nothing about the new share.
            (self.share, self.goal, self.since) = (goal, goal, u64::MAX);
        } else {
            self.goal = if fits { self.share } else { goal };
        }
    }

    /// Before each picture: `frame` is its number, `dt` the seconds since the last one.
    pub fn passed(&mut self, frame: u64, dt: f32) {
        if self.since == u64::MAX {
            self.since = frame;
        }
        self.share = self.goal.clamp(self.share - GOES_PER_S * dt, self.share + COMES_PER_S * dt);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Draws pictures at 60 a second. The card answers three pictures later. `asks`: how full the lists would be with all
    /// distances whole.
    fn draw(t: &mut Thin, frames: std::ops::Range<u64>, at_once: bool, asks: impl Fn(u64) -> f32) -> Vec<f32> {
        let mut out = vec![];
        for f in frames {
            t.passed(f, 1.0 / 60.0);
            out.push(t.now(f));
            if f >= 3 {
                t.counted(f - 3, asks(f - 3) * t.drawn[((f - 3) % 64) as usize].powf(2.2), at_once);
            }
        }
        out
    }

    #[test]
    fn where_all_find_room_the_picture_is_the_old_one() {
        let mut t = Thin::default();
        // To the bit, however the load changes below the mark.
        assert!(draw(&mut t, 0..2000, false, |f| 0.84 * (f as f32 * 0.01).sin().abs()).iter().all(|s| s.to_bits() == 1.0f32.to_bits()));
        assert!(t.is_calm());
    }

    /// A meadow of more than plants may take ends within their share, which is less beside a wood, and one that fits stays as it is.
    #[test]
    fn a_meadow_leaves_the_land_its_room() {
        let trials = gpu::rows::Trials { lean: true, tight: true, most: 850, ..Default::default() };
        let sizes = PoolSizes { trials, ..PoolSizes::LAPTOP }.lean();
        let [most, least] = gpu::rows::LEAN_PLANTS.map(|part| part * 850_000.0);
        for (wants, others, short, room, whole) in
            [(900_000.0, 200_000, false, most, false), (900_000.0, 700_000, false, least, false), (900_000.0, 640_000, true, least, false), (190_000.0, 200_000, false, most, true)]
        {
            let mut t = Thin::default();
            draw(&mut t, 0..600, false, |_| plants(wants as u32, others, short, &sizes));
            let takes = wants * t.share.powf(2.2);
            assert!(takes <= room && takes > 0.7 * room && (t.share == 1.0) == whole, "{takes} of {room} at {}", t.share);
        }
        // What all else found room for beside them it finds again: neither goes to and fro.
        let room = sizes.for_plants(600_000);
        assert!((sizes.for_world(room as u32) - 600_000.0).abs() < 2.0 && room > least && room < most, "{room}");
    }

    #[test]
    fn a_new_place_is_right_after_a_few_pictures_and_always_the_same() {
        let settle = |before: f32| {
            let mut t = Thin::default();
            draw(&mut t, 0..200, false, |_| before);
            t.jumped(200);
            draw(&mut t, 200..230, true, |_| 1.9);
            assert!(t.is_calm());
            t.share
        };
        let share = settle(0.1);
        assert!((0.75..0.85).contains(&(1.9 * share.powf(2.2))), "{share}");
        assert_eq!(share, settle(5.0));
    }

    #[test]
    fn in_flight_it_goes_by_a_little_and_comes_back_slowly() {
        let mut t = Thin::default();
        // Into the city within four seconds, to and fro over its edge, and out again.
        let city = |f: u64| match f {
            0..240 => 0.1 + 0.85 * f as f32 / 240.0,
            240..1200 => 0.95 + 0.04 * (f as f32 * 0.05).sin(),
            _ => 0.3,
        };
        let shares = draw(&mut t, 0..6000, false, city);
        for (f, w) in shares.windows(2).enumerate() {
            assert!(w[0] - w[1] <= GOES_PER_S / 60.0 + 1e-6 && w[1] - w[0] <= COMES_PER_S / 60.0 + 1e-6, "{f}");
        }
        // Nothing overflows on the way, and at the end all is as before.
        assert!((0..1200).all(|f| city(f) * shares[f as usize].powf(2.2) < 1.0));
        assert_eq!(shares[5999], 1.0);
        // Standing over the edge it hasn't gone up and down.
        let turns = shares[400..1200].windows(3).filter(|w| (w[1] - w[0]) * (w[2] - w[1]) < 0.0).count();
        assert_eq!(turns, 0);
    }

    #[test]
    fn what_overflows_comes_right_at_once() {
        let mut t = Thin::default();
        let shares = draw(&mut t, 0..100, false, |f| if f < 50 { 0.5 } else { 1.6 });
        assert_eq!(shares[52], 1.0);
        assert!(1.6 * shares[56].powf(2.2) < 0.9, "{}", shares[56]);
    }

    #[test]
    fn coarser_shapes_come_before_fewer_copies() {
        // The lists as a phone has them.
        let sizes = PoolSizes { spots: 131_072, instances: 131_072, ..PoolSizes::SMALL };
        let s = Counts { portions: 30_000, copies_looked_at: 30_000, full: 0.95 };
        assert!(load(s, &sizes, 1000, 0.8) < FULL[0]);
        assert!(load(s, &sizes, 1000, 0.45) > FULL[1]);
        // The city at eye height, all of it, as reckoned for a phone.
        assert!(load(Counts { portions: 114_728, ..s }, &sizes, 1000, 1.0) > FULL[1]);
    }
}
