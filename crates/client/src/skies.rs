//! Which zones the camera is in, and how much of each. The sky itself is one for the whole world, `heaven.rs`; by these shares goes what
//! belongs to the camera and not to a place: the haze past a border, dark corners, the lens, and what two zones have of their own
//! below the horizon or in the sea. In the middle of a zone it is all that zone's. Over the road strip between two zones one blends
//! into the other, by where the camera is, so it stands still when the camera does.
//!
//! What a zone shows there itself comes in only once it is whole: its shader and its coarse pictures. Until then the neighbour's stays,
//! and then it goes over softly. All other zones are whole at once.

use glam::Vec3;
use gpu::rows::CELL_METRES;

/// Metres from a zone's centre to where the blend starts. It ends as far inside the next one.
const STARTS: f32 = 250.0;
/// A zone's lens, and how far the eye is open for who looks in from outside, change the light of the whole picture. On the narrow strip
/// of the road one would see that as a step, so they come on evenly, from so many metres before the border to so many past it.
pub const LENS_WAY: [f32; 2] = [250.0, 150.0];
/// A zone's eye: nothing at its border, so that no neighbour's picture is touched, and all of it so many metres inside.
pub const EYE_WAY: [f32; 2] = [0.0, 60.0];
/// Seconds a sky needs to come or go at the least, for jumps and very fast flight.
const LEAST: f32 = 0.3;
/// The same for one that comes late, before everybody's eyes.
const LATE: f32 = 1.5;
/// And for one that comes late after a jump: there all else in the picture is new too.
const JUMPED: f32 = 0.45;
/// After so many seconds a sky comes without its clouds, if all else of it is there: a tile may be broken for good.
const PATIENCE: f32 = 20.0;

/// What there is of a zone's own sky.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Own {
    Nothing,
    /// All but some tiles of its clouds.
    NoClouds,
    Whole,
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Sky {
    pub cell: [i32; 2],
    /// Not its own, only the engine's in its colours: at the very start, when no other sky could stay.
    pub plain: bool,
    /// All of them together make 1. The first is never 0.
    pub share: f32,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Skies {
    pub shown: [Sky; 4],
    /// Of those that belong to the place, so many aren't whole yet.
    missing: u32,
    /// One came late and is still on its way in.
    late: bool,
    /// The camera was put elsewhere, and the skies of that place aren't all in yet.
    jumped: bool,
    /// Seconds since something of them is missing.
    waited: f32,
    /// After a jump the engine's own sky, in the colours of the place, stands in at once, and not the one from before. A
    /// card with little room waits up to `PATIENCE` for clouds, and so long nobody should fly under another zone's sky.
    plain_first: bool,
}

/// How much of the neighbour beyond the nearer edge belongs to a place, from 0 to a half.
fn across(at: f32, starts: f32) -> f32 {
    let t = ((at.abs() - starts) / (CELL_METRES - 2.0 * starts)).clamp(0.0, 0.5);
    t * t * (3.0 - 2.0 * t)
}

/// The places round the camera and the share of each where the blend starts so many metres from a zone's centre: `heaven.rs`.
pub fn shares_from(starts: f32, cell: [i32; 2], at: [f32; 2], is_zone: impl Fn([i32; 2]) -> bool) -> [([i32; 2], f32); 4] {
    wanted(cell, at, starts, is_zone).map(|s| (s.cell, s.share))
}

/// How far one has come to the zone so many cells away, 0 to 1 and evenly, on the way from `before` metres before its border to `inside`
/// metres past it. `at`: metres from the centre of the cell one is in.
pub fn come(cells: [i32; 2], at: [f32; 2], [before, inside]: [f32; 2]) -> f32 {
    let whole = CELL_METRES * 0.5 - inside;
    let [x, z] = [0, 1].map(|i| ((cells[i] as f32 * CELL_METRES - at[i]).abs() - whole).max(0.0));
    (1.0 - x.hypot(z) / (before + inside)).clamp(0.0, 1.0)
}

/// What belongs to a place. At a corner four zones meet.
fn wanted(cell: [i32; 2], at: [f32; 2], starts: f32, is_zone: impl Fn([i32; 2]) -> bool) -> [Sky; 4] {
    let [x, z] = at.map(|v| across(v, starts));
    let [to_x, to_z] = at.map(|v| if v < 0.0 { -1 } else { 1 });
    let mut out = [
        (0, 0, (1.0 - x) * (1.0 - z)),
        (to_x, 0, x * (1.0 - z)),
        (0, to_z, (1.0 - x) * z),
        (to_x, to_z, x * z),
    ]
    .map(|(dx, dz, share)| Sky {
        cell: [cell[0] + dx, cell[1] + dz],
        plain: false,
        share,
    });
    for s in &mut out[1..] {
        if s.share > 0.0 && !is_zone(s.cell) {
            s.share = 0.0; // the end of the world
        }
    }
    whole(out)
}

/// The sun of a zone that takes its shadows from the live picture, and what that zone says about them.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Sun {
    pub to: Vec3,
    /// `World::stands_high`.
    pub high: bool,
    /// `View::sun_from`.
    pub from: f32,
}

/// As near as `ws_sun` in entry.wgsl takes two suns for the same.
fn is_same(a: Vec3, b: Vec3) -> bool {
    a.distance(b) <= 1e-4
}

/// Which of the suns of all kinds of zones it is, counted from 1: the same number for all zones with the same sun. 0: none of them.
pub fn number_of(to: Vec3, mut suns: impl Iterator<Item = Vec3>) -> u32 {
    suns.position(|s| is_same(s, to)).map_or(0, |i| i as u32 + 1)
}

/// So much more of the sky the next sun has to have before the live picture goes over to it: some 2 m past a border. Whoever stands on
/// the line, or steps to and fro there, keeps the one they came with.
const SLACK: f32 = 0.1;
/// Seconds in which live shadows go: they lie mostly behind the camera by then.
const GOES: f32 = 1.0;
/// And in which those of the next sun come. That takes longer, for they lie ahead, and may turn a whole landscape from sunlit to dark.
const COMES: f32 = 2.5;
/// The most of that in one picture, in seconds: where pictures take long the shadows take longer, and still don't jump.
const MOST: f32 = 0.05;

/// For whose sun the live shadow picture is drawn, and how much it counts beside the baked sun. There is one picture for one sun, and
/// only land with that sun reads it. So on the way to a border nothing changes. Past it the shadows of the zone behind fade into its
/// baked sun, then the picture changes its sun while it counts for nothing, and the next zone's come.
#[derive(Clone, Copy, Debug, Default)]
pub struct LiveSun {
    pub of: Option<Sun>,
    /// `View::sun_there`.
    pub there: f32,
}

impl LiveSun {
    /// `suns`: the share of the sky, 0 if it takes no shadows from there, and the sun of each zone in view. Zones with the same sun count as
    /// one. `drawn`: the sun of the picture that is read already; a new one takes some pictures to be drawn, and would come all at once.
    /// `dt`: None for a still picture and after a jump, which take what belongs to the place.
    pub fn step(&mut self, suns: &[(f32, Sun)], drawn: Option<Vec3>, dt: Option<f32>) {
        let shown = || suns.iter().filter(|s| s.0 > 0.0);
        let same = |to: Vec3| shown().filter(move |s| is_same(s.1.to, to));
        let all = |to: Vec3| same(to).map(|s| s.0).sum::<f32>();
        // Of the same sun the zone that has most of the sky, and of two that are the same in that too the first.
        let most = |a: &&(f32, Sun), b: &&(f32, Sun)| b.0.total_cmp(&a.0);
        let best = shown().min_by(|a, b| all(b.1.to).total_cmp(&all(a.1.to)).then(most(a, b))).map(|s| s.1);
        let Some(dt) = dt else {
            *self = LiveSun { of: best, there: best.is_some() as u32 as f32 };
            return;
        };
        let dt = dt.clamp(0.0, MOST);
        if let Some(now) = &mut self.of {
            let has = all(now.to);
            if has > 0.0 && best.is_none_or(|b| all(b.to) <= has + SLACK) {
                if let Some((_, zone)) = same(now.to).min_by(most) {
                    (now.high, now.from) = (zone.high, zone.from);
                }
                if drawn == Some(now.to) {
                    self.there = (self.there + dt / COMES).min(1.0);
                }
                return;
            }
            self.there = (self.there - dt / GOES).max(0.0);
        }
        if self.there == 0.0 {
            self.of = best;
        }
    }
}

fn whole(mut skies: [Sky; 4]) -> [Sky; 4] {
    let sum: f32 = skies.iter().map(|s| s.share).sum();
    for s in &mut skies {
        s.share /= sum;
    }
    skies
}

fn only(mut skies: [Sky; 4], stays: impl Fn(&Sky) -> bool) -> Option<[Sky; 4]> {
    for s in &mut skies {
        s.share *= stays(s) as u32 as f32;
    }
    skies.iter().any(|s| s.share > 0.0).then(|| whole(skies))
}

impl Skies {
    pub fn new(plain_first: bool) -> Skies {
        Skies { plain_first, ..Skies::default() }
    }

    /// Skies that belong here and aren't whole, or came late and are still on their way in. One that takes longer
    /// than `PATIENCE` may never come: its zone's file can't be had. Nothing else waits for it.
    pub fn unsettled(&self) -> u32 {
        match self.waited > PATIENCE {
            true => 0,
            false => self.missing.max(self.late as u32),
        }
    }

    /// Somebody has put the camera elsewhere. The very start is none: there one looks on.
    pub fn jump(&mut self) {
        self.jumped = self.shown[0].share > 0.0;
    }

    /// What the camera should see until all that belongs to the place is whole: those of them that are, or else what
    /// it saw before.
    fn until_then(&self, wanted: [Sky; 4], is_whole: impl Fn([i32; 2]) -> bool) -> [Sky; 4] {
        only(wanted, |s| is_whole(s.cell))
            .or_else(|| only(self.shown, |s| !s.plain && is_whole(s.cell)))
            .unwrap_or(wanted.map(|s| Sky { plain: true, ..s }))
    }

    /// Moves towards what belongs to the place. `dt` is in seconds, or None to be there at once.
    /// `own`: what there is of the own sky of the zone in this cell. True while it is still on its way.
    pub fn step(
        &mut self,
        cell: [i32; 2],
        at: [f32; 2],
        is_zone: impl Fn([i32; 2]) -> bool,
        own: impl Fn([i32; 2]) -> Own,
        dt: Option<f32>,
    ) -> bool {
        let mut wanted = wanted(cell, at, STARTS, is_zone);
        let lacks = |s: &Sky| s.share > 0.0 && own(s.cell) != Own::Whole;
        self.waited = match wanted.iter().any(lacks) {
            true => self.waited + dt.unwrap_or(0.0),
            false => 0.0,
        };
        let takes_any = self.waited > PATIENCE;
        let is_whole = |cell| match own(cell) {
            Own::Nothing => false,
            Own::NoClouds => takes_any,
            Own::Whole => true,
        };
        let misses = |s: &&Sky| s.share > 0.0 && !is_whole(s.cell);
        self.missing = wanted.iter().filter(misses).count() as u32;
        let stands_in = self.plain_first && (self.jumped || self.shown[0].plain);
        if self.missing > 0 {
            wanted = match stands_in {
                true => only(wanted, |s| is_whole(s.cell)).unwrap_or(wanted.map(|s| Sky { plain: true, ..s })),
                false => self.until_then(wanted, is_whole),
            };
            self.late = true;
        }
        // All else in the picture is new too, so this one doesn't come softly.
        let dt = dt.filter(|_| !(stands_in && self.jumped && wanted[0].plain));
        let takes = match (self.late, self.jumped) {
            (false, _) => LEAST,
            (true, true) => JUMPED,
            (true, false) => LATE,
        };
        let most = dt.map_or(2.0, |dt| dt / takes);
        let mut all = [Sky::default(); 8];
        let mut used = 0;
        let is_same = |a: &Sky, b: &Sky| (a.cell, a.plain) == (b.cell, b.plain);
        let share_in = |list: &[Sky; 4], one| {
            let same = list.iter().filter(|s| is_same(s, one));
            same.map(|s| s.share).sum::<f32>()
        };
        let mut moves = false;
        for s in self.shown.iter().chain(&wanted) {
            if s.share <= 0.0 || all[..used].iter().any(|a| is_same(a, s)) {
                continue;
            }
            let (from, to) = (share_in(&self.shown, s), share_in(&wanted, s));
            moves |= (to - from).abs() > most + 1e-4;
            all[used] = Sky {
                share: from + (to - from).clamp(-most, most),
                ..*s
            };
            used += 1;
        }
        all.sort_unstable_by(|a, b| b.share.total_cmp(&a.share));
        self.shown = whole([all[0], all[1], all[2], all[3]]);
        let is_on_its_way = moves || self.missing > 0;
        self.late &= is_on_its_way;
        self.jumped &= is_on_its_way;
        moves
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
        s.step(cell, [x, z], |_| true, |_| Own::Whole, None);
        s
    }

    fn whole_if(is_whole: impl Fn([i32; 2]) -> bool) -> impl Fn([i32; 2]) -> Own {
        move |c| if is_whole(c) { Own::Whole } else { Own::Nothing }
    }

    /// The largest step that any sky's share makes in one frame, over so many seconds in the middle of a cell.
    fn steps(s: &mut Skies, cell: [i32; 2], is_whole: impl Fn([i32; 2]) -> bool, secs: f32) -> f32 {
        let mut most = 0.0f32;
        for _ in 0..(secs * 60.0) as u32 {
            let was = *s;
            s.step(cell, [0.0; 2], |_| true, whole_if(&is_whole), Some(1.0 / 60.0));
            for one in was.shown.iter().chain(&s.shown) {
                let of = |s: &Skies| {
                    let same = |o: &&Sky| (o.cell, o.plain) == (one.cell, one.plain);
                    s.shown.iter().filter(same).map(|o| o.share).sum::<f32>()
                };
                most = most.max((of(&was) - of(s)).abs());
            }
        }
        most
    }

    #[test]
    fn a_neighbours_sky_stays_until_the_next_is_whole() {
        let mut s = at([0, 0], 0.0, 0.0);
        // Put into a zone far away, whose sky is nowhere near.
        assert_eq!(steps(&mut s, [5, 5], |c| c == [0, 0], 3.0), 0.0);
        assert_eq!((share(&s, [0, 0]), s.missing), (1.0, 1));
        // Now it is there, and comes in softly. Until it is in, not all is there.
        s.step([5, 5], [0.0; 2], |_| true, |_| Own::Whole, Some(0.0));
        assert_eq!((s.missing, s.unsettled()), (0, 1));
        let most = steps(&mut s, [5, 5], |_| true, 2.0);
        assert!(most > 0.0 && most < 0.012, "{most}");
        assert!((share(&s, [5, 5]) - 1.0).abs() < 1e-3 && s.unsettled() == 0);
    }

    #[test]
    fn after_a_jump_a_late_sky_is_in_soon_and_over_a_border_slowly() {
        let secs_to_come_in = |jumps: bool| {
            let mut s = at([0, 0], 0.0, 0.0);
            if jumps {
                s.jump();
            }
            assert_eq!(steps(&mut s, [1, 0], |c| c == [0, 0], 3.0), 0.0);
            let mut frames = 1;
            while s.step([1, 0], [0.0; 2], |_| true, |_| Own::Whole, Some(1.0 / 60.0)) {
                frames += 1;
            }
            // The next late one, with no jump before it, takes its time again.
            assert!(!s.jumped && !s.late);
            frames as f32 / 60.0
        };
        let (jumped, flown) = (secs_to_come_in(true), secs_to_come_in(false));
        assert!((0.4..=0.5).contains(&jumped), "{jumped}");
        assert!((1.4..=1.6).contains(&flown), "{flown}");
    }

    #[test]
    fn where_room_is_short_a_plain_sky_stands_in_after_a_jump() {
        let mut s = Skies { plain_first: true, ..at([0, 0], 0.0, 0.0) };
        s.jump();
        let own = |c| if c == [0, 0] { Own::Whole } else { Own::NoClouds };
        s.step([5, 5], [0.0; 2], |_| true, own, Some(1.0 / 60.0));
        assert_eq!((share(&s, [0, 0]), share(&s, [5, 5]), s.shown[0].plain, s.missing), (0.0, 1.0, true, 1));
        // The zone's own comes in softly as soon as it's whole, and is then all there is.
        let most = steps(&mut s, [5, 5], |_| true, 1.0);
        assert!(most > 0.0 && most < 0.04, "{most}");
        assert!(!s.shown[0].plain && s.shown[0].share > 0.999 && s.unsettled() == 0);
        // Who flies over a border keeps the neighbour's until then, as ever.
        assert_eq!(steps(&mut s, [6, 5], |c| c == [5, 5], 1.0), 0.0);
        assert!(!s.shown[0].plain && share(&s, [5, 5]) == 1.0);
    }

    #[test]
    fn over_a_border_the_one_that_is_whole_fills_the_sky() {
        let mut s = Skies::default();
        let is_whole = |c| c == [0, 0];
        s.step([0, 0], [EDGE, 0.0], |_| true, whole_if(is_whole), None);
        assert_eq!((share(&s, [0, 0]), s.missing), (1.0, 1));
        s.step([1, 0], [0.0; 2], |_| true, whole_if(is_whole), Some(0.1));
        assert_eq!((share(&s, [0, 0]), s.missing), (1.0, 1));
    }

    #[test]
    fn a_broken_cloud_holds_nobody_up_for_ever() {
        let mut s = at([0, 0], 0.0, 0.0);
        let own = |c| if c == [0, 0] { Own::Whole } else { Own::NoClouds };
        let mut run = |secs: f32| {
            for _ in 0..(secs * 10.0) as u32 {
                s.step([5, 5], [0.0; 2], |_| true, own, Some(0.1));
            }
            s
        };
        assert_eq!(share(&run(PATIENCE - 1.0), [0, 0]), 1.0);
        let s = run(5.0);
        assert!(share(&s, [5, 5]) > 0.999 && s.unsettled() == 0);
    }

    #[test]
    fn nothing_waits_for_ever_for_a_sky_that_cannot_be_had() {
        let mut s = at([0, 0], 0.0, 0.0);
        let mut run = |secs: f32| {
            for _ in 0..(secs * 10.0) as u32 {
                s.step([5, 5], [0.0; 2], |_| true, whole_if(|c| c == [0, 0]), Some(0.1));
            }
            s
        };
        assert_eq!(run(PATIENCE - 1.0).unsettled(), 1);
        let s = run(2.0);
        assert_eq!((share(&s, [0, 0]), s.missing, s.unsettled()), (1.0, 1, 0));
    }

    #[test]
    fn with_no_other_the_plain_one_goes_over_softly() {
        let mut s = Skies::default();
        s.step([0, 0], [0.0; 2], |_| true, |_| Own::Nothing, None);
        assert!(s.shown[0].plain && s.shown[0].share == 1.0 && s.missing == 1);
        let most = steps(&mut s, [0, 0], |_| true, 2.0);
        assert!(most > 0.0 && most < 0.012, "{most}");
        assert!(!s.shown[0].plain && s.shown[0].share > 0.999);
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

    /// The lens of a city: none 250 m before its border, all of it 150 m past it, and no hundred metres have more than a quarter of the way.
    /// It is the same seen from the cell before and from its own.
    #[test]
    fn a_lens_comes_on_evenly_on_the_way_in() {
        let to = |m: f32| come([1, 0], [CELL_METRES * 0.5 + m, 40.0], LENS_WAY);
        assert_eq!((to(-251.0), to(151.0)), (0.0, 1.0));
        for m in (-250..150).step_by(10) {
            assert!((to(m as f32 + 100.0) - to(m as f32)) < 0.2501);
            let inside = come([0, 0], [m as f32 - CELL_METRES * 0.5, 40.0], LENS_WAY);
            assert!((to(m as f32) - inside).abs() < 1e-3);
        }
    }

    const SUNS: [[Vec3; 4]; 4] = [
        [Vec3::X, Vec3::Y, Vec3::Z, Vec3::NEG_X],
        [Vec3::X, Vec3::Y, Vec3::Y, Vec3::X],
        [Vec3::X, Vec3::Y, Vec3::X, Vec3::X],
        [Vec3::X; 4],
    ];

    /// What four zones round a corner have to say so many metres from the first one's middle.
    fn suns(of: [Vec3; 4], x: f32, z: f32) -> [(f32, Sun); 4] {
        let cell = [x, z].map(|v| (v / CELL_METRES).round() as i32);
        let s = at(cell, x - cell[0] as f32 * CELL_METRES, z - cell[1] as f32 * CELL_METRES);
        s.shown.map(|s| {
            let zone = s.cell[0].clamp(0, 1) + 2 * s.cell[1].clamp(0, 1);
            (s.share, Sun { to: of[zone as usize], high: zone == 1, from: 100.0 * zone as f32 })
        })
    }

    /// Goes a way of so many metres to a picture, `dt` seconds each, and stands for a while at its end. No picture may show a jump. As
    /// on the card a picture for a new sun is read from the twelfth on. What comes back is how often the sun changed.
    fn goes(live: &mut LiveSun, of: [Vec3; 4], way: &[[f32; 2]], dt: f32) -> u32 {
        let (mut changed, mut drawn) = (0, 12);
        let stands = std::iter::repeat_n(way.last().unwrap(), (5.0 / dt.min(MOST)) as usize);
        for [x, z] in way.iter().chain(stands) {
            let was = *live;
            let read = live.of.filter(|_| drawn >= 12).map(|s| s.to);
            live.step(&suns(of, *x, *z), read, Some(dt));
            let step = live.there - was.there;
            assert!((-MOST / GOES - 1e-6..=MOST / COMES + 1e-6).contains(&step), "a jump at {x}, {z}: {was:?}, {live:?}");
            drawn += 1;
            if live.of.map(|s| s.to) != was.of.map(|s| s.to) {
                assert_eq!(live.there, 0.0, "seen to change at {x}, {z}: {was:?}, {live:?}");
                (changed, drawn) = (changed + 1, 0);
            }
            assert!(drawn >= 12 || live.there == 0.0, "it counts before it is drawn");
        }
        changed
    }

    fn line(from: [f32; 2], to: [f32; 2], step: f32) -> Vec<[f32; 2]> {
        let n = ((to[0] - from[0]).hypot(to[1] - from[1]) / step).ceil();
        (0..=n as u32).map(|i| [0, 1].map(|a| from[a] + (to[a] - from[a]) * i as f32 / n)).collect()
    }

    fn still(of: [Vec3; 4], [x, z]: [f32; 2]) -> LiveSun {
        let mut live = LiveSun::default();
        live.step(&suns(of, x, z), None, None);
        live
    }

    /// On foot, at a gallop and in flight, with fast pictures and slow ones.
    #[test]
    fn live_shadows_go_and_come_past_a_border_and_out_and_back_all_is_as_before() {
        for of in SUNS {
            for speed in [1.5, 15.0, 60.0] {
                for dt in [1.0 / 120.0, 1.0 / 30.0, 0.1] {
                    let (from, to) = ([EDGE - 60.0, 0.0], [EDGE + 60.0, 0.0]);
                    let mut live = still(of, from);
                    let begun = (live.of, live.there);
                    let changes = (of[0] != of[1]) as u32;
                    assert_eq!(goes(&mut live, of, &line(from, to, speed * dt), dt), changes);
                    assert_eq!((live.of, live.there), (still(of, to).of, 1.0), "all of the next zone's");
                    assert_eq!(goes(&mut live, of, &line(to, from, speed * dt), dt), changes);
                    assert_eq!((live.of, live.there), begun, "out and back");
                }
            }
        }
    }

    /// A zone throws shadows into the picture that it reads: `CellRow::throws`.
    #[test]
    fn zones_with_the_same_sun_have_the_same_number() {
        let near = Vec3::new(1.0, 5e-5, 0.0);
        let all = [Vec3::X, Vec3::Y, near, Vec3::Y, Vec3::new(1.0, 1e-3, 0.0)];
        assert_eq!(all.map(|to| number_of(to, all.into_iter())), [1, 2, 1, 2, 5]);
        assert_eq!(number_of(Vec3::Z, all.into_iter()), 0);
    }

    #[test]
    fn up_to_a_border_live_shadows_stay_whole() {
        let mut live = still(SUNS[0], [0.0, 0.0]);
        for [x, z] in line([0.0, 0.0], [EDGE + 1.5, 0.0], 0.25) {
            live.step(&suns(SUNS[0], x, z), Some(Vec3::X), Some(1.0 / 60.0));
            assert_eq!((live.of.map(|s| s.to), live.there), (Some(Vec3::X), 1.0), "at {x}");
        }
    }

    #[test]
    fn who_steps_to_and_fro_on_a_border_sees_no_live_shadow_jump() {
        let mut live = still(SUNS[0], [EDGE - 5.0, 0.0]);
        for (wide, most) in [(1.5, 0), (3.0, 80), (12.0, 80)] {
            for step in [0.05, 0.4, 1.0] {
                let turns = (0..40).map(|i| [EDGE + if i % 2 == 0 { wide } else { -wide }, 0.0]).collect::<Vec<_>>();
                let way = turns.windows(2).flat_map(|w| line(w[0], w[1], step)).collect::<Vec<_>>();
                assert!(goes(&mut live, SUNS[0], &way, 1.0 / 60.0) <= most, "{wide} m to both sides");
            }
        }
    }

    /// Wherever that is: while the old ones go, before the next are there, and while they come.
    #[test]
    fn who_turns_round_past_a_border_sees_live_shadows_go_on_from_where_they_are() {
        for speed in [1.5, 5.0, 15.0] {
            for past in (0..=60).map(|m| m as f32) {
                let (from, turn) = ([EDGE - 10.0, 0.0], [EDGE + past, 0.0]);
                let mut live = still(SUNS[0], from);
                let begun = (live.of, live.there);
                let step = speed / 60.0;
                let way = [line(from, turn, step), line(turn, from, step)].concat();
                assert!(goes(&mut live, SUNS[0], &way, 1.0 / 60.0) <= 2);
                assert_eq!((live.of, live.there), begun, "turned {past} m past it, at {speed} m/s");
            }
        }
    }

    #[test]
    fn at_a_corner_of_four_zones_live_shadows_never_jump() {
        for of in SUNS {
            for dt in [1.0 / 120.0, 0.05] {
                // Straight over it, round it in circles, and to and fro on it.
                let over = line([EDGE - 50.0; 2], [EDGE + 50.0; 2], 15.0 * dt);
                let round = |wide: f32| (0..2000).map(move |i| (i as f32 * 0.01).sin_cos()).map(move |(a, b)| [EDGE + wide * a, EDGE + wide * b]);
                let way = over.into_iter().chain(round(0.5)).chain(round(4.0)).chain(round(40.0)).chain([[EDGE + 50.0; 2]]).collect::<Vec<_>>();
                let mut live = still(of, way[0]);
                let changed = goes(&mut live, of, &way, dt);
                assert_eq!((live.of, live.there), (still(of, [EDGE + 50.0; 2]).of, 1.0));
                assert!(of != [Vec3::X; 4] || changed == 0, "all have the same sun");
            }
        }
    }

    #[test]
    fn a_still_picture_has_the_live_shadows_of_its_place_whatever_was_before() {
        for of in SUNS {
            for place in [[0.0, 0.0], [EDGE - 0.1, 0.0], [EDGE + 0.1, 0.0], [EDGE + 0.1, EDGE - 0.1], [EDGE; 2]] {
                for before in [LiveSun::default(), still(of, [EDGE * 2.0; 2]), LiveSun { there: 0.3, ..still(of, [EDGE * 2.0, 0.0]) }] {
                    let mut live = before;
                    live.step(&suns(of, place[0], place[1]), None, None);
                    let alone = still(of, place);
                    assert_eq!((live.of, live.there), (alone.of, 1.0), "at {place:?}");
                }
            }
        }
        let mut live = still(SUNS[0], [0.0; 2]);
        live.step(&[], None, None);
        assert_eq!((live.of, live.there), (None, 0.0), "no zone in view takes its shadows from there");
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
            s.step([cell, 0], inside, |_| true, |_| Own::Whole, Some(1.0 / 120.0));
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
        while s.step([5, 5], [0.0, 0.0], |_| true, |_| Own::Whole, Some(1.0 / 60.0)) {
            frames += 1;
            assert!(frames < 60);
        }
        assert!((15..=20).contains(&frames), "{frames}");
        assert!((share(&s, [5, 5]) - 1.0).abs() < 1e-3);
    }

    #[test]
    fn past_the_last_zone_nothing_blends_in() {
        let mut s = Skies::default();
        s.step([0, 0], [EDGE, 0.0], |c| c == [0, 0], |_| Own::Whole, None);
        assert_eq!(share(&s, [0, 0]), 1.0);
    }
}
