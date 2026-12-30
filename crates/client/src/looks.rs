//! What each zone has of its own in light: how its shade is lit, whether it takes the sun from the shadow picture, and how
//! dark the corners of the picture are. The zone says it itself, `zone.look` in its TypeScript: see `traits.rs`. `world`
//! writes it into the card's rows.

use crate::params::Params;
use format::Space;
use glam::Vec3;
use gpu::beams::Beams;
use gpu::eye::{Eye, Side};
use gpu::rows::Lens;
use crate::traits::numbers;
use std::sync::atomic::{AtomicU32, Ordering::Relaxed};

/// How a zone's light and picture are finished. All 0: as for every zone that says nothing.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Look {
    /// How what is in the shade is lit. 0 dims the light of sky and ground, together, by the share of open sky that the
    /// cook found.
    /// 1: a plain hemisphere light, which nothing dims.
    /// 2: the sky's light by the share of sky that is seen, and the light off the ground on top of it.
    /// It holds for a zone's first space, under the open sky. Caves and vaults are spaces of their own and stay.
    /// Whose own shaders light everything needs none: they don't ask for the share of open sky.
    pub shade: f32,
    /// Where `shade` doesn't hold: the zone's own shaders give things in the shade this part of the sky's light back, less
    /// than 1.
    pub back: f32,
    /// By which power of the distance its lamps get weaker, 1 to 2. 0: the zone says nothing, and it is 2, as in nature.
    pub lamp_fade: f32,
    /// It takes the sun from the shadow picture and not from what the cook stored at the corners of triangles.
    pub shadows: bool,
    /// With `shadows`: its houses go up as far as one flies. Elsewhere who flies high has only roofs and ground below, and the
    /// shadow picture reaches the less far for it; here there are walls all round.
    pub tall: bool,
    /// With `shadows`: from so many metres towards the sun things still throw one. 0: the zone says nothing, and it is
    /// `gpu::sun::ABOVE`.
    pub shadows_from: f32,
    /// How much sun a leaf gets on the outside of a crown where it faces the sun, as a share; less the more it faces away,
    /// down to none. For crowns the shadow picture doesn't reach. Less than 1, as it shares a number with the bits below.
    pub crowns: f32,
    /// How bright a painted point glows goes across a triangle, and not how many times its colour: `ws_glow` in shade.wgsl.
    pub even: bool,
    /// How much darker the corners of the picture are, and from where on: `Looks::frame` in crates/gpu.
    pub frame: [f32; 2],
    /// The wide glow round bright things, `shrink` in bloom.wgsl, and how strong each of its three sizes is; 0 is none.
    pub wide: f32,
    /// How bright light has to be to the eye to glow, and then it glows whole: `Looks::code_from`. 0: only what of it is over
    /// white glows.
    pub glow_from: f32,
    /// The lens that opens in the dark and closes in the light, for a zone whose original has one.
    pub lens: Option<Lens>,
    /// The eye that gets used to dark and bright, for a zone that asks for one, and what is different in its halls.
    pub eye: Option<Eye>,
    pub eye_halls: Option<[Side; 2]>,
    /// How far the eye is open for who looks in from another zone, up to 1. 0: the zone says nothing, and it is as far open
    /// as inside. See `Looks::seen`.
    pub outside: f32,
    /// How strong the dark lines are where things meet, contact.wgsl; 1 is plain, 0 is none.
    pub contact: f32,
    /// How strong the shafts of sun are, `rays` in shafts.wgsl; 0 is none.
    pub shafts: f32,
    /// Sunbeams in the air, for a zone that has `shadows`.
    pub beams: Option<Beams>,
    /// How much of each part of the world's air it has, 0 to 1: `ZoneRow::air`. It holds under the open sky.
    pub air: [f32; 4],
    /// Below the horizon it shows what its own sky's shader paints there, a sea of cloud. Above it all zones have the world's sky.
    pub below: bool,
    /// It is lit for the evening, and so much of the light the sky has over it; 0 is day, like everywhere.
    pub evening: f32,
    /// So small a computer's picture may get, as a part of the screen's width and height, where the usual smallest isn't enough:
    /// `fit::Pace::may_go_to`. 0: the zone says nothing.
    pub least: f32,
}

impl Look {
    /// All that `read` knows.
    pub const WORDS: [&str; 22] = [
        "shade", "back", "crowns", "wide", "frame", "shadows", "shadows_from", "even", "tall", "glow_from", "lens", "outside", "shafts", "below", "evening",
        "eye", "eye_halls", "contact", "beams", "air", "lamp_fade", "least",
    ];

    /// One line of a zone's traits. None if its numbers are wrong; a word of a later version is left out.
    pub fn read(&mut self, what: &str, rest: &[&str]) -> Option<()> {
        let share = |n: &f32| (0.0..1.0).contains(n);
        match what {
            "shade" => [self.shade] = numbers(rest).filter(|[n]| [0.0, 1.0, 2.0].contains(n))?,
            "back" => [self.back] = numbers(rest).filter(|[n]| share(n))?,
            "crowns" => [self.crowns] = numbers(rest).filter(|[n]| share(n))?,
            "wide" => [self.wide] = numbers(rest)?,
            "glow_from" => [self.glow_from] = numbers(rest).filter(|[n]| *n >= 0.0)?,
            "shadows_from" => [self.shadows_from] = numbers(rest).filter(|[n]| (100.0..=gpu::sun::ABOVE).contains(n))?,
            "lamp_fade" => [self.lamp_fade] = numbers(rest).filter(|[n]| (1.0..=2.0).contains(n))?,
            "tall" => self.tall = numbers(rest)? != [0.0],
            "below" => self.below = numbers(rest)? != [0.0],
            "evening" => [self.evening] = numbers(rest).filter(|[n]| *n == 0.0 || (0.05..=1.0).contains(n))?,
            "least" => [self.least] = numbers(rest).filter(|[n]| (0.5..=crate::fit::SMALLEST).contains(n))?,
            "lens" if rest == ["0"] => self.lens = None, // a trial without the zone's own
            "lens" => {
                let [exposure, key, share, most] = numbers(rest).filter(|n: &[f32; 4]| n.iter().all(|n| *n > 0.0))?;
                self.lens = Some(Lens { exposure, key, share, most });
            }
            "eye" if rest == ["0"] => self.eye = None,
            "eye" => {
                let [a, b, c, d, e, f, up, down] = numbers(rest)?;
                let [bright, dark] = sides([a, b, c, d, e, f])?;
                let speed = Some([up, down]).filter(|s| s.iter().all(|s| (0.05..=20.0).contains(s)))?;
                self.eye = Some(Eye { bright, dark, speed });
            }
            "eye_halls" => self.eye_halls = Some(sides(numbers(rest)?)?),
            "outside" => [self.outside] = numbers(rest).filter(|[n]| *n > 0.0 && *n <= 1.0)?,
            "contact" => [self.contact] = numbers(rest).filter(|[n]| (0.0..=2.0).contains(n))?,
            "shafts" => [self.shafts] = numbers(rest).filter(|[n]| (0.0..=4.0).contains(n))?,
            "air" => self.air = numbers(rest).filter(|n: &[f32; 4]| n.iter().all(|n| (0.0..=1.0).contains(n)) && (n[1] > 0.0 || n[3] == 0.0))?,
            "beams" if rest == ["0"] => self.beams = None,
            "beams" => {
                let [strength, r, g, b, reach, from, to] = numbers(rest)?;
                let fits = (0.0..=8.0).contains(&strength) && [r, g, b].iter().all(|c| (0.0..=1.0).contains(c)) && (8.0..=80.0).contains(&reach) && from < to;
                self.beams = Some(fits.then_some(Beams { strength, colour: [r, g, b], aside: 1.0, reach, high: [from, to] })?);
            }
            "frame" => self.frame = numbers(rest)?,
            "shadows" => self.shadows = numbers(rest)? != [0.0],
            "even" => self.even = numbers(rest)? != [0.0],
            _ => {}
        }
        Some(())
    }
}

/// `above top to below top to` of a zone's eye: it closes above the one and opens below the other, which is no brighter. A top of 0 is
/// none, and it goes to an eighth or to eight times the light at most.
fn sides([above, high, least, below, low, most]: [f32; 6]) -> Option<[Side; 2]> {
    let tops = |t: f32| if t > 0.0 { t } else { f32::INFINITY };
    let fits = below > 0.0 && below <= above && above < 100.0 && high >= 0.0 && low >= 0.0 && tops(low) <= tops(high);
    let goes = (0.125..=1.0).contains(&least) && (1.0..=8.0).contains(&most);
    (fits && goes).then(|| [Side::new([above, high, least]), Side::new([below, low, most])])
}

/// What somebody has looked at in a zone, with the very file of it that goes online, and what is written down but not
/// decided. So one zone can go online alone.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Looks {
    pub own: Look,
    /// Only with `?looks=1`: its own, and in it whatever the zone's trial says, also where that is 0.
    pub trial: Look,
}

/// `Params::looks`: with 1 each zone shows its trial, and with 2 also the shadows and the even glow, whether a zone asks for them or not.
static TRIAL: AtomicU32 = AtomicU32::new(0);
/// `Params::air`: with 1 every zone has all of the world's air, whatever it says.
static EVERYWHERE: AtomicU32 = AtomicU32::new(0);

/// What an address asks for of the two trials, `looks` and `wide`. Online nothing: there it is the same picture for everybody.
fn asked(p: &Params) -> (u32, f32) {
    if p.made.is_empty() {
        (p.looks, p.wide)
    } else {
        (0, 1.0)
    }
}
/// Before the first zone's rows are written.
pub fn try_out(p: &Params) {
    let (trial, wider) = asked(p);
    TRIAL.store(trial, Relaxed);
    WIDER.store(wider.to_bits(), Relaxed);
    EVERYWHERE.store((p.made.is_empty() && p.air == Some(true)) as u32, Relaxed);
}

/// In `ZoneRow::light`'s second number.
const SHADOW: u32 = 1;
const GLOW: u32 = 2;

impl Looks {
    fn now(&self, trial: u32) -> Look {
        let look = if trial > 0 { self.trial } else { self.own };
        Look { shadows: look.shadows || trial > 1, even: look.even || trial > 1, ..look }
    }

    fn light(&self, space: usize, trial: u32) -> [f32; 4] {
        let (look, is_open) = (self.now(trial), space == 0);
        let bits = if look.shadows && is_open { SHADOW } else { 0 } | if look.even { GLOW } else { 0 };
        [
            if is_open && look.shade > 0.0 { look.shade } else { look.back },
            bits as f32 + if is_open { look.crowns } else { 0.0 },
            0.0,
            0.0,
        ]
    }

    /// `ZoneRow::light` of a zone's space.
    pub fn light_of(&self, space: usize) -> [f32; 4] {
        self.light(space, TRIAL.load(Relaxed))
    }

    /// `ZoneRow::air` of a zone's space: a hall under the ground has none of it.
    pub fn air_of(&self, space: usize) -> [f32; 4] {
        match (space, EVERYWHERE.load(Relaxed)) {
            (0, 0) => self.now(TRIAL.load(Relaxed)).air,
            (0, _) => [1.0; 4],
            _ => [0.0; 4],
        }
    }

    /// Whether it has any of the world's air: `Uses::air`. Its halls have none.
    pub fn has_air(&self) -> bool {
        self.air_of(0) != [0.0; 4]
    }

    /// `Looks::frame` in crates/gpu, or none.
    pub fn frame(&self) -> [f32; 2] {
        self.now(TRIAL.load(Relaxed)).frame
    }

    /// Whether a zone has shadows from the picture however high one flies.
    pub fn stands_high(&self) -> bool {
        self.now(TRIAL.load(Relaxed)).tall
    }

    /// From how many metres towards the sun things throw a live shadow in a zone: `View::sun_from`.
    pub fn shadows_from(&self) -> f32 {
        Some(self.now(TRIAL.load(Relaxed)).shadows_from).filter(|&m| m > 0.0).unwrap_or(gpu::sun::ABOVE)
    }

    /// `LampRow::slower` of a zone's lamps.
    pub fn lamps_slower(&self) -> f32 {
        Some(self.now(TRIAL.load(Relaxed)).lamp_fade).filter(|&p| p > 0.0).map_or(0.0, |p| 1.0 - p / 2.0)
    }

    /// How much of its light the sky has over a zone that is lit for the evening.
    pub fn evening(&self) -> Option<f32> {
        Some(self.now(TRIAL.load(Relaxed)).evening).filter(|&e| e > 0.0)
    }

    /// How small a computer's picture may get in a zone, if it says so.
    pub fn least(&self) -> Option<f32> {
        Some(self.now(TRIAL.load(Relaxed)).least).filter(|&l| l > 0.0)
    }

    /// Whether a zone's own sky is seen below the horizon.
    pub fn shows_below(&self) -> bool {
        self.now(TRIAL.load(Relaxed)).below
    }

    /// From where on light glows whole in a zone, or 0: `Looks::code_from` in crates/gpu.
    pub fn glow_from(&self) -> f32 {
        self.now(TRIAL.load(Relaxed)).glow_from
    }

    /// The lens of a zone, or none.
    pub fn lens(&self) -> Option<Lens> {
        self.now(TRIAL.load(Relaxed)).lens
    }

    /// The eye of a zone for a camera that has come so far into it, and is under its open sky by `open`, 1, or in one of its halls, 0.
    pub fn eye(&self, share: f32, open: f32) -> Option<Eye> {
        let look = self.now(TRIAL.load(Relaxed));
        look.eye.filter(|_| share > 0.0).map(|e| e.here(share, look.eye_halls.map(|h| (h, 1.0 - open))))
    }

    /// How much of its light a zone shows to the camera, `share` of whose sky is the zone's: all of it inside, `outside` from
    /// elsewhere. On the way each step looks as large as the one before.
    pub fn seen(&self, share: f32) -> f32 {
        let outside = self.now(TRIAL.load(Relaxed)).outside;
        if outside > 0.0 { outside.powf(1.0 - share.clamp(0.0, 1.0)) } else { 1.0 }
    }

    /// How strong the wide glow of a zone is, or 0.
    pub fn wide(&self) -> f32 {
        self.now(TRIAL.load(Relaxed)).wide * f32::from_bits(WIDER.load(Relaxed))
    }

    /// How strong the dark lines of a zone are where things meet, or 0.
    pub fn contact(&self) -> f32 {
        self.now(TRIAL.load(Relaxed)).contact
    }

    /// How strong the shafts of sun of a zone are, or 0.
    pub fn shafts(&self) -> f32 {
        self.now(TRIAL.load(Relaxed)).shafts
    }
}

impl Looks {
    /// The sunbeams of a zone where they have so much of their strength, or none. Without live shadows nobody knows where they are.
    /// `or`: what a zone has that says nothing of them.
    pub fn beams(&self, share: f32, or: Option<Beams>) -> Option<Beams> {
        let look = self.now(TRIAL.load(Relaxed));
        look.beams.or(or).filter(|_| look.shadows && share > 0.0).map(|b| Beams { strength: b.strength * share, ..b })
    }
}

/// How strong shafts of sun are for whoever has so much of a zone's sky: whole in the zone, and none where a neighbour has as
/// much of it. There the sun to go by changes, and it would jump.
pub fn shafts_at(strength: f32, share: f32) -> f32 {
    strength * (2.0 * share - 1.0).clamp(0.0, 1.0)
}

/// `ZoneRow::light` for a shape that belongs to many zones at once: only what all of them have.
pub fn light_of_all<'a>(mut zones: impl Iterator<Item = &'a Looks>) -> [f32; 4] {
    let glows = zones.all(|z| z.now(TRIAL.load(Relaxed)).even);
    [0.0, if glows { GLOW as f32 } else { 0.0 }, 0.0, 0.0]
}

pub fn takes_shadows(light: [f32; 4]) -> bool {
    light[1] as u32 & SHADOW != 0
}

/// `?wide=0` leaves the wide glow out, `?wide=1.5` makes it half as strong again: the bits of the number.
static WIDER: AtomicU32 = AtomicU32::new(1f32.to_bits());

/// Which of a zone's spaces somebody is in, in its metres: the smallest whose box they stand in, or the open one, the first.
/// A hall under the ground has a sun and an air of its own, and the haze that lies low over the land would fill it.
/// It takes the file's own spaces. Their rows on the card all have the box of the whole zone, for the air: see `space_row`.
pub fn space_round(spaces: &[Space], at: Vec3) -> usize {
    let size = |s: &Space| (0..3).map(|k| s.box_max[k] - s.box_min[k]).product::<f32>();
    let holds = |s: &Space| (0..3).all(|k| (s.box_min[k]..=s.box_max[k]).contains(&at[k]));
    let halls = spaces.iter().enumerate().skip(1);
    let round = halls.filter(|(_, r)| holds(r));
    round
        .min_by(|a, b| size(a.1).total_cmp(&size(b.1)))
        .map_or(0, |(n, _)| n)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn no_address_changes_the_picture_online() {
        let mut p = Params::parse("?looks=1&wide=0").unwrap();
        assert_eq!(asked(&p), (1, 0.0));
        p.made = "-45".into();
        assert_eq!(asked(&p), asked(&Params::default()));
    }

    /// `World::contact` adds up these, and at 0 the renderer makes nothing for them and takes the last step it always took.
    #[test]
    fn dark_lines_are_only_where_a_zone_asks_for_them() {
        assert_eq!(Looks::default().contact(), 0.0);
        let mut own = Look::default();
        own.read("contact", &["0.8"]).unwrap();
        assert_eq!(Looks { own, ..Looks::default() }.contact(), 0.8);
        assert!(own.read("contact", &["2.1"]).is_none() && Params::default().contact.is_none());
    }

    #[test]
    fn a_zone_may_say_how_its_lamps_fade() {
        let mut own = Look::default();
        assert_eq!(Looks::default().lamps_slower(), 0.0, "what every zone has that says nothing");
        own.read("lamp_fade", &["1.6"]).unwrap();
        assert!((Looks { own, ..Looks::default() }.lamps_slower() - 0.2).abs() < 1e-6);
        for odd in [&["0.9"][..], &["2.1"], &["0"], &["NaN"], &["1.6", "2"], &[]] {
            assert!(own.read("lamp_fade", odd).is_none(), "{odd:?}");
        }
    }

    #[test]
    fn a_zone_may_say_from_how_far_things_throw_a_shadow() {
        let mut own = Look::default();
        assert_eq!(Looks::default().shadows_from(), 800.0, "what every zone has that says nothing");
        own.read("shadows_from", &["280"]).unwrap();
        assert_eq!(Looks { own, ..Looks::default() }.shadows_from(), 280.0);
        for odd in [&["99"][..], &["801"], &["0"], &["NaN"], &["near"], &["280", "1"], &[]] {
            assert!(own.read("shadows_from", odd).is_none(), "{odd:?}");
        }
        // An older page reads this word as this one reads the next: it leaves it out, and all throws as before.
        assert_eq!((own.read("shadows_of_tomorrow", &["280"]), own.shadows_from), (Some(()), 280.0));
    }

    #[test]
    fn a_zone_may_have_a_lens_and_a_glow_of_its_own() {
        let mut own = Look::default();
        for (what, rest) in [("lens", "1 0.057 0.516 1.5"), ("glow_from", "3.432"), ("tall", "1")] {
            own.read(what, &rest.split(' ').collect::<Vec<_>>()).unwrap();
        }
        let zone = Looks { own, ..Looks::default() };
        assert_eq!(zone.lens(), Some(Lens { exposure: 1.0, key: 0.057, share: 0.516, most: 1.5 }));
        assert!(zone.stands_high() && zone.glow_from() == 3.432);
        let none = Looks::default();
        assert!(none.lens().is_none() && !none.stands_high() && none.glow_from() == 0.0);
        assert!(own.read("lens", &["1", "0.057", "0.516"]).is_none() && own.read("lens", &["1", "0", "1", "1"]).is_none());
    }

    #[test]
    fn a_zone_may_have_an_eye_that_gets_used_to_dark_and_bright() {
        let mut own = Look::default();
        for (what, rest) in [("eye", "0.42 0 0.66 0.16 0.24 1.7 1.5 3"), ("eye_halls", "0.1 0.3 0.8 0.1 0.3 1.4")] {
            own.read(what, &rest.split(' ').collect::<Vec<_>>()).unwrap();
        }
        let zone = Looks { own, ..Looks::default() };
        let inside = zone.eye(1.0, 1.0).unwrap();
        assert_eq!((inside.bright, inside.dark), (Side::new([0.42, 0.0, 0.66]), Side::new([0.16, 0.24, 1.7])));
        assert_eq!((inside.speed, zone.eye(1.0, 0.0).unwrap().dark), ([1.5, 3.0], Side::new([0.1, 0.3, 1.4])));
        assert!((zone.eye(0.5, 1.0).unwrap().dark.to * 2.0 - inside.dark.to).abs() < 1e-6, "half of it on the way in");
        assert!(zone.eye(0.0, 1.0).is_none() && Looks::default().eye(1.0, 1.0).is_none());
        for odd in ["0.1 0 0.66 0.2 0 1.7 1 1", "0.4 0 1.1 0.2 0 1.7 1 1", "0.4 0 0.5 0.2 0 0.9 1 1", "0.4 0.3 0.5 0.2 0.5 1 1 1", "0.4 0 0.5 0.2 0 1 0 1", "1 1"] {
            assert!(own.read("eye", &odd.split(' ').collect::<Vec<_>>()).is_none(), "{odd}");
        }
        assert!(own.read("eye", &["0"]).is_some() && own.eye.is_none());
    }

    #[test]
    fn from_outside_a_zone_is_as_dark_as_it_says_and_goes_over_without_a_jump() {
        let zone = Looks { own: Look { outside: 0.45, ..Look::default() }, ..Looks::default() };
        assert_eq!((zone.seen(1.0), zone.seen(0.0)), (1.0, 0.45));
        let steps: Vec<f32> = (0..=100).map(|i| zone.seen(i as f32 / 100.0)).collect();
        assert!(steps.windows(2).all(|w| w[0] < w[1] && w[1] / w[0] < 1.01));
        assert_eq!(Looks::default().seen(0.0), 1.0, "a zone that says nothing");
    }

    #[test]
    fn a_zone_that_says_nothing_has_nothing_of_its_own() {
        let none = Looks::default();
        assert_eq!([none.light(0, 0), none.light(1, 0), none.light(0, 1)], [[0.0; 4]; 3], "in a trial neither");
        assert_eq!(none.light(0, 2), [0.0, 3.0, 0.0, 0.0], "with all switched on");
        assert_eq!(none.now(0), Look::default());
    }

    #[test]
    fn its_own_shade_shadows_and_crowns_are_under_the_open_sky() {
        let own = Look { shade: 2.0, shadows: true, crowns: 0.8, ..Look::default() };
        let zone = Looks { own, ..Looks::default() };
        assert_eq!(zone.light(0, 0), [2.0, 1.8, 0.0, 0.0]);
        assert_eq!(zone.light(1, 0), [0.0; 4], "under a roof");
        assert!(takes_shadows(zone.light(0, 0)) && !takes_shadows(zone.light(1, 0)));
        let own = Look { shade: 1.0, shadows: true, even: true, ..Look::default() };
        let zone = Looks { own, ..Looks::default() };
        assert_eq!(zone.light(0, 0), [1.0, 3.0, 0.0, 0.0]);
        assert_eq!(zone.light(1, 0), [0.0, 2.0, 0.0, 0.0], "a vault");
    }

    #[test]
    fn what_nobody_has_decided_shows_only_in_a_trial() {
        let own = Look { back: 0.75, wide: 1.4, ..Look::default() };
        let zone = Looks { own, trial: Look { shade: 1.0, frame: [0.288, 0.15], wide: 0.0, ..own } };
        assert_eq!([zone.light(0, 0), zone.light(1, 0)], [[0.75, 0.0, 0.0, 0.0]; 2]);
        assert_eq!((zone.now(0).frame, zone.now(0).wide), ([0.0; 2], 1.4));
        assert_eq!([zone.light(0, 1), zone.light(1, 1)], [[1.0, 0.0, 0.0, 0.0], [0.75, 0.0, 0.0, 0.0]], "and no shadows of which nobody spoke");
        assert_eq!((zone.now(1).frame, zone.now(1).wide), ([0.288, 0.15], 0.0), "a 0 counts too");
        assert_eq!([zone.light(0, 2), zone.light(1, 2)], [[1.0, 3.0, 0.0, 0.0], [0.75, 2.0, 0.0, 0.0]]);
    }

    #[test]
    fn numbers_that_would_mean_something_else_are_refused() {
        let read = |what: &str, rest: &[&str]| Look::default().read(what, rest);
        assert!(read("back", &["1"]).is_none(), "from 1 on it is a shade of its own");
        assert!(read("crowns", &["1"]).is_none(), "it would be one of the bits");
        assert!(read("shade", &["3"]).is_none());
        assert!(read("frame", &["0.2"]).is_none());
        assert!(read("shafts", &["-1"]).is_none() && read("shafts", &["1.3"]).is_some());
    }

    #[test]
    fn a_zone_has_as_much_of_the_worlds_air_as_it_says() {
        let mut own = Look::default();
        own.read("air", &["1", "0.5", "1", "0"]).unwrap();
        let zone = Looks { own, trial: own };
        assert_eq!([zone.air_of(0), zone.air_of(1)], [[1.0, 0.5, 1.0, 0.0], [0.0; 4]], "a hall has none");
        assert_eq!(Looks::default().air_of(0), [0.0; 4], "and who says nothing has none either");
        // The shade of clouds is a part of the light.
        for odd in ["1 1 1", "1.1 1 1 1", "-0.1 1 1 1", "1 0 1 1", "1 1 1 warm"] {
            assert!(own.read("air", &odd.split(' ').collect::<Vec<_>>()).is_none(), "{odd}");
        }
    }

    #[test]
    fn a_zone_with_live_shadows_may_have_sunbeams() {
        let mut own = Look { shadows: true, ..Look::default() };
        own.read("beams", &["1.3", "1", "0.815", "0.51", "44", "14", "34"]).unwrap();
        let plain = Beams { strength: 1.3, colour: [1.0, 0.815, 0.51], aside: 1.0, reach: 44.0, high: [14.0, 34.0] };
        let zone = Looks { own, ..Looks::default() };
        assert_eq!((zone.beams(1.0, None), zone.beams(0.0, None)), (Some(plain), None));
        assert_eq!(zone.beams(0.5, None).unwrap().strength, 0.65);
        assert!(Looks { own: Look { shadows: false, ..own }, ..zone }.beams(1.0, None).is_none() && Looks::default().beams(1.0, None).is_none());
        for odd in ["9 1 1 1 44 14 34", "1 1 1 1 4 14 34", "1 1 1 1 44 34 14", "1 2 1 1 44 14 34", "1"] {
            assert!(own.read("beams", &odd.split(' ').collect::<Vec<_>>()).is_none(), "{odd}");
        }
    }

    #[test]
    fn no_shaft_is_left_where_the_next_zones_sun_takes_over() {
        assert_eq!([0.2, 0.5, 0.75, 1.0].map(|share| shafts_at(1.2, share)), [0.0, 0.0, 0.6, 1.2]);
    }

    #[test]
    fn whoever_is_in_a_hall_has_the_halls_light() {
        let space = |box_min, box_max| Space { box_min, box_max, ..Default::default() };
        let open = space([-280.0, -13.0, -280.0], [280.0, 195.0, 280.0]);
        let deep = space([-250.0, -249.0, -250.0], [250.0, -40.0, 250.0]);
        let vault = space([180.0, -71.0, -90.0], [220.0, -39.0, 80.0]);
        let zone = [open, deep, vault];
        for (at, space) in [
            ([200.0, 2.0, 0.0], 0),
            ([200.0, -68.0, 60.0], 2),
            ([0.0, -100.0, 0.0], 1),
            // Under the land and in no hall: the open one's, as before there were halls.
            ([0.0, -20.0, 0.0], 0),
        ] {
            assert_eq!(space_round(&zone, Vec3::from(at)), space, "{at:?}");
        }
        assert_eq!(space_round(&[], Vec3::ZERO), 0);
        // Why it can't ask the rows: a hall's holds everybody in the zone.
        let row = crate::zone::space_row(&vault, &[-280.0, -249.0, -280.0, 280.0, 195.0, 280.0]);
        assert_eq!((row.box_min, row.box_max[1]), ([-280.0, -249.0, -280.0, 0.0], 195.0));
    }
}
